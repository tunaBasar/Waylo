package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupPassenger;
import com.waylo.crmservice.domain.GroupRequest;
import com.waylo.crmservice.dto.GroupDtos.CheckedRow;
import com.waylo.crmservice.dto.GroupDtos.PassengerCheck;
import com.waylo.crmservice.dto.GroupDtos.PassengerUpload;
import com.waylo.crmservice.dto.GroupDtos.PassengerView;
import com.waylo.crmservice.dto.GroupDtos.TravellerImport;
import com.waylo.crmservice.dto.TravellerDtos.TravellerRequest;
import com.waylo.crmservice.dto.TravellerDtos.TravellerResponse;
import com.waylo.crmservice.exception.GroupRequestException;
import com.waylo.crmservice.exception.TravellerException;
import com.waylo.crmservice.repository.GroupPassengerRepository;
import com.waylo.crmservice.repository.GroupRequestRepository;
import com.waylo.crmservice.exception.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * DECISIONS-3112-CONTRACT 7.4 passenger list of an ACCEPTED group request. The list is checked row by row before anything
 * is stored; a list with an error stores nothing. Rows are stored encrypted (PassengerCrypto), screens get masked values,
 * the full export is for operations only. Rows are deleted the day after "last travel day + 30 days". No value is logged.
 */
@Service
public class GroupPassengerService {

    public static final int RETENTION_DAYS = 30;
    public static final int MAX_FILE_BYTES = 1_000_000;
    private static final char SEP = '\u001F';
    private static final Logger log = LoggerFactory.getLogger(GroupPassengerService.class);

    private final GroupRequestRepository requests;
    private final GroupPassengerRepository passengers;
    private final PassengerCrypto crypto;
    private final TravellerService travellers;
    private final GroupClock clock;

    public GroupPassengerService(GroupRequestRepository requests, GroupPassengerRepository passengers, PassengerCrypto crypto,
                                 TravellerService travellers, GroupClock clock) {
        this.requests = requests;
        this.passengers = passengers;
        this.crypto = crypto;
        this.travellers = travellers;
        this.clock = clock;
    }

    /** customerId null: operations upload for any request. */
    @Transactional
    public PassengerCheck upload(UUID customerId, UUID requestId, PassengerUpload body) {
        GroupRequest r = request(customerId, requestId);
        if (r.getStatus() != GroupRequest.Status.ACCEPTED) {
            throw GroupRequestException.conflict("GROUP_PASSENGERS_STATE", "Yolcu listesi yalnızca kabul edilmiş bir teklif için yüklenebilir.");
        }
        requireCrypto();
        PassengerListReader.Result result = PassengerListReader.read(bytes(body), clock.today());
        List<CheckedRow> rows = result.rows().stream().map(GroupPassengerService::checked).toList();
        boolean store = result.ok() && (body == null || !Boolean.TRUE.equals(body.dryRun()));
        if (!store) return new PassengerCheck(rows, result.fileErrors(), false, result.rows().size());
        passengers.deleteByRequest(requestId);
        LocalDate deleteAfter = r.getEndDate().plusDays(RETENTION_DAYS);
        Instant now = clock.now();
        int pos = 0;
        for (PassengerListReader.Passenger p : result.passengers()) {
            passengers.save(new GroupPassenger(requestId, ++pos, crypto.encrypt(serialize(p)), deleteAfter, now));
        }
        return new PassengerCheck(rows, List.of(), true, pos);
    }

    @Transactional(readOnly = true)
    public List<PassengerView> list(UUID customerId, UUID requestId) {
        request(customerId, requestId);
        requireCrypto();
        List<PassengerView> out = new ArrayList<>();
        for (GroupPassenger g : passengers.findByRequestIdOrderByPositionAsc(requestId)) {
            out.add(masked(g.getPosition(), deserialize(crypto.decrypt(g.getPayloadEnc()))));
        }
        return out;
    }

    @Transactional
    public void deleteList(UUID customerId, UUID requestId) {
        request(customerId, requestId);
        passengers.deleteByRequest(requestId);
    }

    /** Operations only (the controller checks ADMIN). UTF-8 with BOM, semicolon, formula cells escaped. */
    @Transactional(readOnly = true)
    public byte[] exportCsv(UUID requestId) {
        request(null, requestId);
        requireCrypto();
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Sıra;Ad;Soyad;Doğum tarihi;Cinsiyet;Kimlik türü;Kimlik no;Uyruk\r\n");
        for (GroupPassenger g : passengers.findByRequestIdOrderByPositionAsc(requestId)) {
            PassengerListReader.Passenger p = deserialize(crypto.decrypt(g.getPayloadEnc()));
            sb.append(g.getPosition()).append(';')
                    .append(csvCell(p.firstName())).append(';')
                    .append(csvCell(p.lastName())).append(';')
                    .append(p.birthDate() == null ? "" : String.format("%02d.%02d.%04d", p.birthDate().getDayOfMonth(),
                            p.birthDate().getMonthValue(), p.birthDate().getYear())).append(';')
                    .append("FEMALE".equals(p.gender()) ? "K" : "E").append(';')
                    .append(TravellerIdentity.PASSPORT.equals(p.identityType()) ? "Pasaport" : "T.C.").append(';')
                    .append(csvCell(p.identityNumber())).append(';')
                    .append(csvCell(p.nationality())).append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    /** Daily at 03:30 Istanbul. Returns the number of deleted rows. */
    @Scheduled(cron = "${waylo.crm.group.passenger-purge-cron:0 30 3 * * *}", zone = "Europe/Istanbul")
    @Transactional
    public int purgeDue() {
        int n = passengers.deleteDue(clock.today());
        if (n > 0) log.info("Group passenger purge deleted {} rows", n);
        return n;
    }

    /**
     * "Yolcularım" import with the same reader, up to the saved traveller limit. Not one transaction on purpose: every
     * traveller is saved on its own, a full list or a duplicate only skips that row. Passport rows are saved without the
     * passport (Yolcularım needs its expiry date, the template has none).
     */
    public TravellerImport importTravellers(UUID customerId, PassengerUpload body) {
        PassengerListReader.Result result = PassengerListReader.read(bytes(body), clock.today());
        List<CheckedRow> rows = result.rows().stream().map(GroupPassengerService::checked).toList();
        if (!result.fileErrors().isEmpty() || Boolean.TRUE.equals(body == null ? null : body.dryRun())) {
            return new TravellerImport(0, 0, 0, rows, result.fileErrors());
        }
        Set<String> known = new HashSet<>();
        for (TravellerResponse t : travellers.list(customerId)) known.add(TravellerService.duplicateKey(t.firstName(), t.lastName(), t.birthDate()));
        int free = TravellerService.MAX_TRAVELLERS - known.size();
        int added = 0, dup = 0, over = 0;
        for (PassengerListReader.Row row : result.rows()) {
            PassengerListReader.Passenger p = row.passenger();
            if (p == null) continue;
            String key = TravellerService.duplicateKey(p.firstName(), p.lastName(), p.birthDate());
            if (known.contains(key)) { dup++; continue; }
            if (added >= free) { over++; continue; }
            boolean tckn = TravellerIdentity.TCKN.equals(p.identityType());
            try {
                travellers.create(customerId, new TravellerRequest(p.firstName(), p.lastName(), p.gender(), p.birthDate(),
                        p.nationality(), tckn ? TravellerIdentity.TCKN : null, tckn ? p.identityNumber() : null, null, null));
                known.add(key);
                added++;
            } catch (TravellerException e) {
                if ("TRAVELLER_LIMIT".equals(e.getCode())) over++;
                else dup++;
            }
        }
        return new TravellerImport(added, dup, over, rows, List.of());
    }

    // ---- helpers ----

    private GroupRequest request(UUID customerId, UUID requestId) {
        return requests.findById(requestId).filter(r -> customerId == null || r.getCustomerId().equals(customerId))
                .orElseThrow(() -> new ResourceNotFoundException("GroupRequest", "id", requestId));
    }

    private void requireCrypto() {
        if (!crypto.enabled()) {
            throw new GroupRequestException(HttpStatus.SERVICE_UNAVAILABLE, "GROUP_PASSENGERS_UNAVAILABLE", null,
                    "Yolcu listesi şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.");
        }
    }

    static byte[] bytes(PassengerUpload body) {
        if (body == null) return new byte[0];
        byte[] b;
        if (body.contentBase64() != null && !body.contentBase64().isBlank()) {
            try {
                b = Base64.getDecoder().decode(body.contentBase64().trim());
            } catch (IllegalArgumentException e) {
                throw GroupRequestException.invalid("file", "Dosya okunamadı.");
            }
        } else {
            b = body.text() == null ? new byte[0] : body.text().getBytes(StandardCharsets.UTF_8);
        }
        if (b.length > MAX_FILE_BYTES) throw GroupRequestException.invalid("file", "Dosya en fazla 1 MB olabilir.");
        return b;
    }

    static CheckedRow checked(PassengerListReader.Row r) {
        return new CheckedRow(r.line(), r.errors().isEmpty(), r.errors(), r.passenger() == null ? null : masked(0, r.passenger()));
    }

    static PassengerView masked(int position, PassengerListReader.Passenger p) {
        String initial = p.lastName() == null || p.lastName().isEmpty() ? "" : p.lastName().substring(0, 1) + ".";
        return new PassengerView(position, p.firstName(), initial, p.birthDate() == null ? null : p.birthDate().getYear(), p.gender(),
                p.identityType(), TravellerIdentity.mask(p.identityType(), p.identityNumber()), p.nationality());
    }

    /** A cell that starts with =, +, - or @ (also after a tab or CR) is prefixed with ' so a spreadsheet never runs it. */
    static String csvCell(String v) {
        if (v == null) return "";
        String s = v;
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) s = "'" + s;
        if (s.contains(";") || s.contains("\"") || s.contains("\n") || s.contains("\r")) s = "\"" + s.replace("\"", "\"\"") + "\"";
        return s;
    }

    static String serialize(PassengerListReader.Passenger p) {
        return String.join(String.valueOf(SEP), "v1", p.firstName(), p.lastName(), p.birthDate().toString(), p.gender(),
                p.identityType(), p.identityNumber(), p.nationality());
    }

    static PassengerListReader.Passenger deserialize(String s) {
        String[] f = s.split(String.valueOf(SEP), -1);
        return new PassengerListReader.Passenger(f[1], f[2], LocalDate.parse(f[3]), f[4], f[5], f[6], f[7]);
    }
}
