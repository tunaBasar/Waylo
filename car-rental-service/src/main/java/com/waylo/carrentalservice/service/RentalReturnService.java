package com.waylo.carrentalservice.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.waylo.carrentalservice.client.AuthGateway;
import com.waylo.carrentalservice.domain.*;
import com.waylo.carrentalservice.event.OutboxWriter;
import com.waylo.carrentalservice.event.PartnerDecisionEvent;
import com.waylo.carrentalservice.event.RentalReturnedEvent;
import com.waylo.carrentalservice.exception.ApiException;
import com.waylo.carrentalservice.exception.BusinessRuleException;
import com.waylo.carrentalservice.exception.ConflictException;
import com.waylo.carrentalservice.exception.ResourceNotFoundException;
import com.waylo.carrentalservice.repository.CategoryRateRepository;
import com.waylo.carrentalservice.repository.RentalRepository;
import com.waylo.carrentalservice.repository.RentalReturnPhotoRepository;
import com.waylo.carrentalservice.repository.RentalReturnRepository;
import com.waylo.carrentalservice.rules.DocumentFiles;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * DECISIONS-3112 1.3 to 1.6: the return record of a rental. Saving it writes a {@link RentalReturnedEvent} in the same
 * transaction (package-booking-service releases the escrow once). Corrections by the company within 24 hours of the first
 * version add a new version, every version is kept. Extra charges are information only, they never change money at Waylo.
 */
@Service
public class RentalReturnService {

    public static final int MAX_PHOTOS = 8;
    public static final Duration CORRECTION_WINDOW = Duration.ofHours(24);
    public static final Duration OVERDUE_AFTER = Duration.ofHours(3);
    public static final int MAX_REMINDERS = 5;
    public static final Set<String> CHARGE_TYPES = Set.of("LATE", "KM", "FUEL", "DAMAGE", "CLEANING", "OTHER");
    public static final String CHARGES_NOTICE = "Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.";

    /** Partner tab of a rental (1.7). */
    public enum Phase { TO_PICK_UP, ON_RENT, RETURN_PENDING, COMPLETED, CANCELLED }

    public record Charge(String type, BigDecimal amount, String note) { }

    public record ReturnRequest(Instant returnedAt, Integer pickupOdometer, Integer returnOdometer, Integer pickupFuel,
                                Integer returnFuel, ReturnCondition condition, String note, List<Charge> charges,
                                List<UUID> photoIds, String reason) { }

    public record PhotoResponse(UUID id, String fileName, String contentType, long sizeBytes) { }

    public record ReturnView(UUID rentalId, int version, Instant returnedAt, Integer pickupOdometer, Integer returnOdometer,
                             Integer pickupFuel, Integer returnFuel, ReturnCondition condition, String note,
                             List<Charge> charges, BigDecimal chargesTotal, String currency, List<UUID> photoIds,
                             Instant recordedAt, boolean byOperations, String operationsReason, Instant firstRecordedAt,
                             Instant correctableUntil, String chargesNotice) { }

    public record ReturnDetail(ReturnView current, List<ReturnView> versions, RentalFacts facts) { }

    /** What the "Dönüşü kaydet" screen computes with: allowed km and the extra km fee of the rental. */
    public record RentalFacts(UUID rentalId, Instant pickupAt, Instant returnAt, Instant pickedUpAt, Integer pickupOdometer,
                              Integer pickupFuel, Integer allowedKm, BigDecimal extraKmFee, String currency, Phase phase,
                              String moneyNotice, UUID orderId, List<UUID> pickupPhotoIds, BigDecimal lastDayRate,
                              BigDecimal depositAmount, String depositNotice) { }

    /** Lane 2 E: who holds the deposit, as the code does it (Waylo never touches the deposit or the extra amounts). */
    public static final String DEPOSIT_NOTICE = "Depozitoyu kiralama firması teslimde alır. Waylo depozitoyu tutmaz ve ek tutarları tahsil etmez.";
    public static final int MAX_PICKUP_PHOTOS = 8;

    /** A rental whose QR was never scanned (or scanned before the change) opens no money with its return record. */
    public static final String NOT_SCANNED_NOTICE = "Teslimde QR kodu okutulmamış. Bu kiralamanın parası dönüş kaydıyla açılmaz.";

    public record RentalState(UUID rentalId, Phase phase, Instant pickedUpAt, Instant returnRecordedAt, boolean overdue) { }

    public record OverdueRental(UUID rentalId, UUID organizationId, String organizationName, Instant pickupAt,
                                Instant returnAt, Instant pickedUpAt, int remindersSent) { }

    private static final ObjectMapper JSON = new ObjectMapper();

    private final AuthGateway auth;
    private final RentalRepository rentals;
    private final RentalReturnRepository returns;
    private final RentalReturnPhotoRepository photos;
    private final CategoryRateRepository rates;
    private final OutboxWriter outbox;
    private final Clock clock;
    private final Path baseDir;

    public RentalReturnService(AuthGateway auth, RentalRepository rentals, RentalReturnRepository returns,
                               RentalReturnPhotoRepository photos, CategoryRateRepository rates, OutboxWriter outbox,
                               Clock clock, @Value("${waylo.car.documents-dir:/data/car-documents}") String baseDir) {
        this.auth = auth;
        this.rentals = rentals;
        this.returns = returns;
        this.photos = photos;
        this.rates = rates;
        this.outbox = outbox;
        this.clock = clock;
        this.baseDir = Path.of(baseDir).resolve("returns");
    }

    // ---------------------------------------------------------------- partner

    @Transactional(readOnly = true)
    public List<RentalState> partnerStates(UUID userId, UUID orgId) {
        auth.requireFleetManager(userId, orgId);
        List<Rental> list = rentals.findByOrganizationIdAndStatusInOrderByCreatedAtDesc(orgId,
                List.of(RentalStatus.CONFIRMED, RentalStatus.CANCELLED));
        Map<UUID, Instant> recorded = firstRecorded(list.stream().map(r -> r.id).toList());
        Instant now = clock.instant();
        return list.stream().map(r -> {
            Instant rec = recorded.get(r.id);
            Phase p = phase(r, rec != null, now);
            return new RentalState(r.id, p, r.pickedUpAt, rec, p == Phase.RETURN_PENDING);
        }).toList();
    }

    @Transactional(readOnly = true)
    public ReturnDetail partnerDetail(UUID userId, UUID orgId, UUID rentalId) {
        auth.requireFleetManager(userId, orgId);
        return detail(ownRental(orgId, rentalId));
    }

    @Transactional
    public PhotoResponse uploadPhoto(UUID userId, UUID orgId, UUID rentalId, MultipartFile file) {
        auth.requireFleetManager(userId, orgId);
        Rental r = ownRental(orgId, rentalId);
        return storePhoto(r, userId, file);
    }

    @Transactional
    public ReturnDetail record(UUID userId, UUID orgId, UUID rentalId, ReturnRequest req) {
        auth.requireFleetManager(userId, orgId);
        return save(ownRental(orgId, rentalId), userId, req, false);
    }

    /** Lane 2 A: optional photos at the handover, up to 8, while the return is not recorded yet. */
    @Transactional
    public PhotoResponse uploadPickupPhoto(UUID userId, UUID orgId, UUID rentalId, MultipartFile file) {
        auth.requireFleetManager(userId, orgId);
        Rental r = ownRental(orgId, rentalId);
        if (r.pickedUpAt == null) throw new BusinessRuleException("RENTAL_NOT_PICKED_UP", "Araç henüz teslim edilmedi.");
        if (returns.findFirstByRentalIdOrderByVersionDesc(rentalId).isPresent()) {
            throw new BusinessRuleException("PICKUP_PHOTOS_CLOSED", "Dönüş kaydedildi, teslim fotoğrafı eklenemez.");
        }
        if (pickupPhotos(rentalId).size() >= MAX_PICKUP_PHOTOS) {
            throw new BusinessRuleException("TOO_MANY_PHOTOS", "En fazla 8 fotoğraf ekleyebilirsiniz.");
        }
        return storePhoto(r, userId, file, RentalReturnPhoto.KIND_PICKUP);
    }

    private List<RentalReturnPhoto> pickupPhotos(UUID rentalId) {
        return photos.findByRentalId(rentalId).stream().filter(p -> RentalReturnPhoto.KIND_PICKUP.equals(p.kind))
                .sorted(Comparator.comparing(p -> p.createdAt == null ? Instant.EPOCH : p.createdAt)).toList();
    }

    public record PickupValues(Integer odometer, Integer fuel) { }

    /**
     * DECISIONS-3112 1.3: "Teslim bilgileri" right after the scan. The rental takes km and fuel for the first time only (a set
     * value is kept); later corrections belong to the return record.
     */
    @Transactional
    public RentalFacts pickupValues(UUID userId, UUID orgId, UUID rentalId, PickupValues v) {
        auth.requireFleetManager(userId, orgId);
        Rental r = ownRental(orgId, rentalId);
        if (r.pickedUpAt == null) throw new BusinessRuleException("RENTAL_NOT_PICKED_UP", "Araç henüz teslim edilmedi.");
        if (v == null || v.odometer() == null && v.fuel() == null) {
            throw new BusinessRuleException("PICKUP_VALUES_EMPTY", "Kilometre veya yakıt girin.");
        }
        if (v.odometer() != null && (v.odometer() < 0 || v.odometer() > 9_999_999)) {
            throw new BusinessRuleException("INVALID_ODOMETER", "Kilometre 0 veya daha büyük olmalı.");
        }
        fuel(v.fuel());
        if (r.pickupOdometer == null && v.odometer() != null) r.pickupOdometer = v.odometer();
        if (r.pickupFuel == null && v.fuel() != null) r.pickupFuel = v.fuel();
        rentals.save(r);
        return detail(r).facts();
    }

    // ---------------------------------------------------------------- operations

    @Transactional(readOnly = true)
    public List<OverdueRental> overdue() {
        Instant now = clock.instant();
        List<Rental> due = rentals.findReturnOverdue(now.minus(OVERDUE_AFTER));
        Set<UUID> withReturn = new HashSet<>(due.isEmpty() ? List.of() : returns.rentalIdsWithReturn(due.stream().map(r -> r.id).toList()));
        Map<UUID, String> names = new HashMap<>();
        return due.stream().filter(r -> !withReturn.contains(r.id))
                .sorted(Comparator.comparing(r -> r.returnAt))
                .map(r -> new OverdueRental(r.id, r.organizationId,
                        names.computeIfAbsent(r.organizationId, this::orgName), r.pickupAt, r.returnAt, r.pickedUpAt,
                        r.returnRemindersSent)).toList();
    }

    @Transactional(readOnly = true)
    public ReturnDetail adminDetail(UUID rentalId) {
        return detail(rental(rentalId));
    }

    @Transactional
    public PhotoResponse adminUploadPhoto(UUID adminId, UUID rentalId, MultipartFile file) {
        return storePhoto(rental(rentalId), adminId, file);
    }

    /** 1.6: operations record the return for the company, a reason is required; only when none is recorded yet. */
    @Transactional
    public ReturnDetail adminRecord(UUID adminId, UUID rentalId, ReturnRequest req) {
        if (req == null || req.reason() == null || req.reason().isBlank() || req.reason().length() > 500) {
            throw new BusinessRuleException("REASON_REQUIRED", "Lütfen bir gerekçe yazın.");
        }
        Rental r = rental(rentalId);
        if (returns.findFirstByRentalIdOrderByVersionDesc(rentalId).isPresent()) {
            throw new ConflictException("RETURN_ALREADY_RECORDED", "Bu kiralamanın dönüşü zaten kaydedildi.");
        }
        return save(r, adminId, req, true);
    }

    // ---------------------------------------------------------------- customer

    @Transactional(readOnly = true)
    public ReturnDetail customerDetail(UUID userId, UUID rentalId) {
        Rental r = rental(rentalId);
        if (!r.customerId.equals(userId)) throw new ResourceNotFoundException("Rental not found: " + rentalId);
        ReturnDetail d = detail(r);
        return new ReturnDetail(d.current(), d.current() == null ? List.of() : List.of(d.current()), d.facts());
    }

    // ---------------------------------------------------------------- files

    /** Photo of a rental: the company of the rental, the renter or an admin (orgId and userId null). */
    @Transactional(readOnly = true)
    public DocumentService.StoredFile photo(UUID rentalId, UUID photoId, UUID orgId, UUID customerId, boolean admin) {
        Rental r = rental(rentalId);
        boolean allowed = admin || (orgId != null && orgId.equals(r.organizationId))
                || (customerId != null && customerId.equals(r.customerId));
        RentalReturnPhoto p = photos.findById(photoId).filter(x -> x.rentalId.equals(rentalId))
                .orElseThrow(() -> new ResourceNotFoundException("Photo not found: " + photoId));
        if (!allowed) throw new ResourceNotFoundException("Photo not found: " + photoId);
        if (customerId != null && !admin && orgId == null && !RentalReturnPhoto.KIND_PICKUP.equals(p.kind)
                && !inCurrentVersion(rentalId, photoId)) {
            throw new ResourceNotFoundException("Photo not found: " + photoId);
        }
        try {
            return new DocumentService.StoredFile(Files.readAllBytes(baseDir.resolve(p.storageKey)), p.contentType, p.fileName);
        } catch (IOException ex) {
            throw new ResourceNotFoundException("Photo file is not available: " + photoId);
        }
    }

    public void requirePartner(UUID userId, UUID orgId) { auth.requireFleetManager(userId, orgId); }

    // ---------------------------------------------------------------- reminders (1.6)

    /** Once a day at most, up to 5 times: mail the company about each rental waiting for its return record. */
    @Transactional
    public int remindOverdue() {
        Instant now = clock.instant();
        List<Rental> due = rentals.findReturnOverdue(now.minus(OVERDUE_AFTER));
        if (due.isEmpty()) return 0;
        Set<UUID> withReturn = new HashSet<>(returns.rentalIdsWithReturn(due.stream().map(r -> r.id).toList()));
        int n = 0;
        for (Rental r : due) {
            if (withReturn.contains(r.id) || r.returnRemindersSent >= MAX_REMINDERS) continue;
            if (r.returnReminderAt != null && r.returnReminderAt.isAfter(now.minus(Duration.ofHours(24)))) continue;
            r.returnRemindersSent++;
            r.returnReminderAt = now;
            rentals.save(r);
            new PartnerDecisionEvent(r.organizationId, "RENTAL_RETURN", null, "REMINDER", null,
                    "/partner/car/rentals/" + r.id + "/return").writeTo(outbox);
            n++;
        }
        return n;
    }

    // ---------------------------------------------------------------- internals

    private ReturnDetail save(Rental r, UUID actor, ReturnRequest req, boolean byOps) {
        Instant now = clock.instant();
        if (r.status != RentalStatus.CONFIRMED) {
            throw new BusinessRuleException("RENTAL_NOT_RETURNABLE", "Bu kiralamanın dönüşü kaydedilemez.");
        }
        // picked up at the scan; rentals scanned before this change (no pickup time) once their pickup time passed
        if (r.pickedUpAt == null && r.pickupAt.isAfter(now)) {
            throw new BusinessRuleException("RENTAL_NOT_PICKED_UP", "Araç henüz teslim edilmedi.");
        }
        validate(r, req, now);
        List<RentalReturn> versions = returns.findByRentalIdOrderByVersionAsc(r.id);
        if (!versions.isEmpty()) {
            // operations recorded the return (1.6): only operations change it, the company cannot correct it
            if (byOps || versions.get(0).byOperations) {
                throw new ConflictException("RETURN_ALREADY_RECORDED", "Bu kiralamanın dönüşü zaten kaydedildi.");
            }
            if (now.isAfter(versions.get(0).createdAt.plus(CORRECTION_WINDOW))) {
                throw new BusinessRuleException("RETURN_CORRECTION_CLOSED", "Dönüş kaydı 24 saat içinde düzeltilebilir. Bu süre doldu.");
            }
        }
        List<UUID> photoIds = req.photoIds() == null ? List.of() : req.photoIds().stream().distinct().toList();
        for (UUID id : photoIds) {
            photos.findById(id).filter(p -> p.rentalId.equals(r.id) && !RentalReturnPhoto.KIND_PICKUP.equals(p.kind))
                    .orElseThrow(() -> new BusinessRuleException("INVALID_PHOTO", "Fotoğraf bulunamadı."));
        }
        RentalReturn v = new RentalReturn();
        v.id = UUID.randomUUID();
        v.rentalId = r.id;
        v.organizationId = r.organizationId;
        v.version = versions.size() + 1;
        v.returnedAt = req.returnedAt();
        v.pickupOdometer = req.pickupOdometer() != null ? req.pickupOdometer() : r.pickupOdometer;
        v.returnOdometer = req.returnOdometer();
        v.pickupFuel = req.pickupFuel() != null ? req.pickupFuel() : r.pickupFuel;
        v.returnFuel = req.returnFuel();
        v.condition = req.condition();
        v.note = req.note() == null || req.note().isBlank() ? null : req.note().trim();
        v.chargesJson = writeCharges(req.charges());
        v.photoIds = String.join(",", photoIds.stream().map(UUID::toString).toList());
        v.recordedBy = actor;
        v.byOperations = byOps;
        v.operationsReason = byOps ? req.reason().trim() : null;
        returns.saveAndFlush(v);
        new RentalReturnedEvent(r.id, r.organizationId, r.customerId, r.orderCorrelationId, v.version, v.returnedAt,
                v.condition.name(), byOps, r.pickedUpAt).writeTo(outbox);
        new com.waylo.carrentalservice.event.CarReturnNoticeEvent(r.customerId, r.organizationId, v.version > 1,
                v.condition.name(), r.orderCorrelationId == null ? "/orders" : "/orders/" + r.orderCorrelationId,
                readCharges(v.chargesJson), r.currency).writeTo(outbox);
        return detail(r);
    }

    static void validate(Rental r, ReturnRequest req, Instant now) {
        if (req == null || req.returnedAt() == null) throw new BusinessRuleException("RETURN_TIME_REQUIRED", "Dönüş zamanını girin.");
        if (req.returnedAt().isAfter(now.plus(Duration.ofMinutes(5)))) {
            throw new BusinessRuleException("RETURN_TIME_IN_FUTURE", "Dönüş zamanı ileri bir tarih olamaz.");
        }
        // the return form sends whole minutes: a return in the minute of the pickup scan is not before it (live run 31.12)
        if (r.pickedUpAt != null && req.returnedAt().isBefore(r.pickedUpAt.truncatedTo(java.time.temporal.ChronoUnit.MINUTES))) {
            throw new BusinessRuleException("RETURN_BEFORE_PICKUP", "Dönüş zamanı teslim zamanından önce olamaz.");
        }
        if (req.condition() == null) throw new BusinessRuleException("CONDITION_REQUIRED", "Aracın durumunu seçin.");
        int photoCount = req.photoIds() == null ? 0 : (int) req.photoIds().stream().distinct().count();
        if (photoCount > MAX_PHOTOS) throw new BusinessRuleException("TOO_MANY_PHOTOS", "En fazla 8 fotoğraf ekleyebilirsiniz.");
        if (req.condition() == ReturnCondition.DAMAGE) {
            if (req.note() == null || req.note().isBlank()) throw new BusinessRuleException("DAMAGE_NOTE_REQUIRED", "Hasarı açıklayın.");
            if (photoCount < 1) throw new BusinessRuleException("DAMAGE_PHOTO_REQUIRED", "Hasar için en az bir fotoğraf ekleyin.");
        }
        if (req.note() != null && req.note().length() > 2000) throw new BusinessRuleException("NOTE_TOO_LONG", "Not en fazla 2000 karakter olabilir.");
        fuel(req.pickupFuel());
        fuel(req.returnFuel());
        if (req.pickupOdometer() != null && req.pickupOdometer() < 0 || req.returnOdometer() != null && req.returnOdometer() < 0) {
            throw new BusinessRuleException("INVALID_ODOMETER", "Kilometre 0 veya daha büyük olmalı.");
        }
        Integer start = req.pickupOdometer() != null ? req.pickupOdometer() : r.pickupOdometer;
        if (start != null && req.returnOdometer() != null && req.returnOdometer() < start) {
            throw new BusinessRuleException("ODOMETER_BELOW_PICKUP", "Dönüş kilometresi teslim kilometresinden küçük olamaz.");
        }
        if (req.charges() != null) {
            if (req.charges().size() > 20) throw new BusinessRuleException("TOO_MANY_CHARGES", "En fazla 20 ek tutar girilebilir.");
            for (Charge c : req.charges()) {
                if (c == null || c.type() == null || !CHARGE_TYPES.contains(c.type())) {
                    throw new BusinessRuleException("INVALID_CHARGE", "Ek tutarın türünü seçin.");
                }
                if (c.amount() == null || c.amount().signum() <= 0 || c.amount().scale() > 2
                        || c.amount().compareTo(new BigDecimal("1000000")) >= 0) {
                    throw new BusinessRuleException("INVALID_CHARGE", "Ek tutar 0'dan büyük olmalı.");
                }
                if ("OTHER".equals(c.type()) && (c.note() == null || c.note().isBlank())) {
                    throw new BusinessRuleException("INVALID_CHARGE", "Diğer ek tutar için açıklama yazın.");
                }
                if (c.note() != null && c.note().length() > 300) throw new BusinessRuleException("INVALID_CHARGE", "Açıklama en fazla 300 karakter olabilir.");
            }
        }
    }

    private static void fuel(Integer f) {
        if (f != null && (f < 0 || f > 8)) throw new BusinessRuleException("INVALID_FUEL", "Yakıt 0 ile 8 arasında olmalı.");
    }

    static Phase phase(Rental r, boolean recorded, Instant now) {
        if (r.status == RentalStatus.CANCELLED) return Phase.CANCELLED;
        if (recorded) return Phase.COMPLETED;
        if (r.pickedUpAt == null) return Phase.TO_PICK_UP;
        return r.returnAt.plus(OVERDUE_AFTER).isBefore(now) ? Phase.RETURN_PENDING : Phase.ON_RENT;
    }

    private ReturnDetail detail(Rental r) {
        List<RentalReturn> versions = returns.findByRentalIdOrderByVersionAsc(r.id);
        Instant first = versions.isEmpty() ? null : versions.get(0).createdAt;
        List<ReturnView> views = versions.stream().map(v -> view(v, r.currency, first)).toList();
        CategoryRate rate = rates.findByBranchIdAndCategoryAndTransmission(r.pickupBranchId, r.category, r.transmission).orElse(null);
        Integer allowed = r.kmLimitPerDay == null ? null : r.kmLimitPerDay * r.chargeableDays;
        RentalFacts facts = new RentalFacts(r.id, r.pickupAt, r.returnAt, r.pickedUpAt, r.pickupOdometer, r.pickupFuel, allowed,
                rate == null ? null : rate.extraKmFee, r.currency, phase(r, !versions.isEmpty(), clock.instant()),
                r.pickedUpAt == null ? NOT_SCANNED_NOTICE : null, orderId(r.orderCorrelationId),
                pickupPhotos(r.id).stream().map(p -> p.id).toList(), lastDayRate(r), r.depositAmount, DEPOSIT_NOTICE);
        return new ReturnDetail(views.isEmpty() ? null : views.get(views.size() - 1), views, facts);
    }

    private static ReturnView view(RentalReturn v, String currency, Instant first) {
        List<Charge> charges = readCharges(v.chargesJson);
        BigDecimal total = charges.stream().map(Charge::amount).reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2);
        List<UUID> ids = v.photoIds == null || v.photoIds.isBlank() ? List.of()
                : Arrays.stream(v.photoIds.split(",")).map(UUID::fromString).toList();
        return new ReturnView(v.rentalId, v.version, v.returnedAt, v.pickupOdometer, v.returnOdometer, v.pickupFuel,
                v.returnFuel, v.condition, v.note, charges, total, currency, ids, v.createdAt, v.byOperations,
                v.operationsReason, first, first == null ? null : first.plus(CORRECTION_WINDOW), CHARGES_NOTICE);
    }

    /** Lane 2 D: the price of one more day of THIS rental, the last day of its price lines (season included). */
    static BigDecimal lastDayRate(Rental r) {
        List<com.waylo.carrentalservice.dto.CarDtos.PriceLine> lines = com.waylo.carrentalservice.dto.CarDtos.priceLines(r);
        return lines.isEmpty() ? r.dailyRate : lines.get(lines.size() - 1).dailyRate();
    }

    private static UUID orderId(String correlation) {
        try {
            return correlation == null ? null : UUID.fromString(correlation);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private boolean inCurrentVersion(UUID rentalId, UUID photoId) {
        return returns.findFirstByRentalIdOrderByVersionDesc(rentalId)
                .map(v -> v.photoIds != null && v.photoIds.contains(photoId.toString())).orElse(false);
    }

    private PhotoResponse storePhoto(Rental r, UUID actor, MultipartFile file) {
        return storePhoto(r, actor, file, RentalReturnPhoto.KIND_RETURN);
    }

    private PhotoResponse storePhoto(Rental r, UUID actor, MultipartFile file, String kind) {
        if (file == null || file.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "Uploaded file is empty");
        if (file.getSize() > DocumentFiles.MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        }
        if (photos.findByRentalId(r.id).size() >= 40) {
            throw new BusinessRuleException("TOO_MANY_PHOTOS", "Bu kiralama için çok fazla fotoğraf yüklendi.");
        }
        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNREADABLE_FILE", "Uploaded file could not be read");
        }
        String type = DocumentFiles.detectContentType(content);
        if (!type.startsWith("image/")) {
            throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_FILE_TYPE", "Only JPEG and PNG photos are accepted");
        }
        content = com.waylo.carrentalservice.rules.PhotoMetadata.strip(content, type); // no GPS or camera data for the downloaders
        RentalReturnPhoto p = new RentalReturnPhoto();
        p.id = UUID.randomUUID();
        p.rentalId = r.id;
        p.organizationId = r.organizationId;
        p.fileName = DocumentFiles.sanitizeName(file.getOriginalFilename());
        p.contentType = type;
        p.sizeBytes = content.length;
        p.storageKey = UUID.randomUUID().toString();
        p.uploadedBy = actor;
        p.kind = kind;
        try {
            Files.createDirectories(baseDir);
            Files.write(baseDir.resolve(p.storageKey), content);
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "STORAGE_UNAVAILABLE", "Document storage is unavailable");
        }
        photos.save(p);
        return new PhotoResponse(p.id, p.fileName, p.contentType, p.sizeBytes);
    }

    private Map<UUID, Instant> firstRecorded(Collection<UUID> ids) {
        Map<UUID, Instant> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        for (UUID id : returns.rentalIdsWithReturn(ids)) {
            returns.findByRentalIdOrderByVersionAsc(id).stream().findFirst().ifPresent(v -> out.put(id, v.createdAt));
        }
        return out;
    }

    private Rental ownRental(UUID orgId, UUID rentalId) {
        return rentals.findById(rentalId).filter(r -> r.organizationId.equals(orgId))
                .orElseThrow(() -> new ResourceNotFoundException("Rental not found: " + rentalId));
    }

    private Rental rental(UUID rentalId) {
        return rentals.findById(rentalId).orElseThrow(() -> new ResourceNotFoundException("Rental not found: " + rentalId));
    }

    private String orgName(UUID orgId) {
        try {
            return auth.organization(orgId).name();
        } catch (Exception e) {
            return null;
        }
    }

    private static String writeCharges(List<Charge> charges) {
        try {
            return JSON.writeValueAsString(charges == null ? List.of() : charges.stream()
                    .map(c -> new Charge(c.type(), c.amount().setScale(2), c.note() == null || c.note().isBlank() ? null : c.note().trim()))
                    .toList());
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static List<Charge> readCharges(String json) {
        try {
            return json == null || json.isBlank() ? List.of() : JSON.readValue(json, new TypeReference<List<Charge>>() { });
        } catch (Exception e) {
            return List.of();
        }
    }

}
