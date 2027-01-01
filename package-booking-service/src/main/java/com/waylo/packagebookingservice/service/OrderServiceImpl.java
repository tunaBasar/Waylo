package com.waylo.packagebookingservice.service;

import com.waylo.packagebookingservice.client.HotelHoldClient;
import com.waylo.packagebookingservice.client.CarHoldClient;
import com.waylo.packagebookingservice.client.BusHoldClient;
import com.waylo.packagebookingservice.dto.BusOrderCreateRequest;
import com.waylo.packagebookingservice.client.FlightHoldClient;
import com.waylo.packagebookingservice.dto.FlightItemDetails;
import com.waylo.packagebookingservice.dto.FlightOrderCreateRequest;
import com.waylo.packagebookingservice.client.PaymentEscrowClient;
import com.waylo.packagebookingservice.dto.InternalOrderResponse;
import com.waylo.packagebookingservice.domain.Order;
import com.waylo.packagebookingservice.domain.OrderItemVertical;
import com.waylo.packagebookingservice.domain.OrderItem;
import com.waylo.packagebookingservice.domain.OrderStatus;
import com.waylo.packagebookingservice.dto.HotelOrderCreateRequest;
import com.waylo.packagebookingservice.dto.CarOrderCreateRequest;
import com.waylo.packagebookingservice.dto.OrderCreateRequest;
import com.waylo.packagebookingservice.dto.OrderItemCreateRequest;
import com.waylo.packagebookingservice.dto.OrderItemResponse;
import com.waylo.packagebookingservice.dto.OrderResponse;
import com.waylo.packagebookingservice.dto.VoucherResponse;
import com.waylo.packagebookingservice.event.OrderCancelledEvent;
import com.waylo.packagebookingservice.event.OrderCreatedEvent;
import com.waylo.packagebookingservice.event.OrderEventPublisher;
import com.waylo.packagebookingservice.event.FlightTicketingEvent;
import com.waylo.packagebookingservice.event.OrderPaidEvent;
import com.waylo.packagebookingservice.exception.AccessDeniedException;
import com.waylo.packagebookingservice.exception.AuthenticationRequiredException;
import com.waylo.packagebookingservice.exception.BusinessRuleException;
import com.waylo.packagebookingservice.exception.FlightRejectedException;
import com.waylo.packagebookingservice.exception.HotelRejectedException;
import com.waylo.packagebookingservice.exception.ResourceNotFoundException;
import com.waylo.packagebookingservice.repository.OrderItemRepository;
import com.waylo.packagebookingservice.repository.OrderRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.waylo.packagebookingservice.event.OrderExpiredEvent;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * v1 self-service kurali: bir musteri yalniz kendi customerId'si altinda order olusturabilir
 * ve goruntuleyebilir (PRODUCT-ARCHITECTURE.md SS7 "GET /api/v1/me/orders/{id}": getOwnedOrder).
 * Platform-genis cross-customer erisim bu is paketinde yoktur.
 */
@Service
@Transactional
public class OrderServiceImpl implements OrderService {

    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final OrderEventPublisher eventPublisher;
    private final HotelHoldClient hotelHoldClient;
    private final CarHoldClient carHoldClient;
    private final BusHoldClient busHoldClient;
    private final FlightHoldClient flightHoldClient;
    private final UUID flightSellerOrganizationId;
    private final PaymentEscrowClient paymentEscrowClient;
    private final VoucherService voucherService;
    private final PricingApplier pricingApplier;
    private final CancellationPolicyResolver policyResolver;
    private final com.waylo.packagebookingservice.repository.OrderSplitRepository splitRepository;
    private final com.waylo.packagebookingservice.repository.OrderSplitShareRepository shareRepository;
    private final com.waylo.packagebookingservice.client.CrmClient crmClient;
    private final com.waylo.packagebookingservice.client.CheckinClient checkinClient;
    /** D118 order link; setter-injected so the existing constructor (and its tests) stay unchanged. */
    private CuratedPackageService curatedPackageService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setCuratedPackageService(CuratedPackageService curatedPackageService) {
        this.curatedPackageService = curatedPackageService;
    }

    /** DECISIONS-3112 8.3: the local tour hold; setter-injected so the existing constructor (and its tests) stay unchanged. */
    private com.waylo.packagebookingservice.tour.TourHoldService tourHoldService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setTourHoldService(com.waylo.packagebookingservice.tour.TourHoldService tourHoldService) {
        this.tourHoldService = tourHoldService;
    }

    /** Abuse check 01.01.2027: at most N open unpaid orders per customer; setter-injected so the constructor (and its tests) stay unchanged. */
    private OpenOrderLimit openOrderLimit;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setOpenOrderLimit(OpenOrderLimit openOrderLimit) {
        this.openOrderLimit = openOrderLimit;
    }

    private void requireOpenOrderRoom(UUID customerId) {
        if (openOrderLimit != null) openOrderLimit.check(customerId);
    }

    /** D129 special requests in the paid mails; setter-injected so the constructor (and its tests) stay unchanged. */
    private com.waylo.packagebookingservice.specialrequest.SpecialRequestService specialRequestService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setSpecialRequestService(com.waylo.packagebookingservice.specialrequest.SpecialRequestService s) {
        this.specialRequestService = s;
    }

    private com.waylo.packagebookingservice.tour.TourHoldService tours() {
        if (tourHoldService == null) throw new BusinessRuleException("TOUR_NOT_AVAILABLE", "Tours are not available");
        return tourHoldService;
    }

    public OrderServiceImpl(OrderRepository orderRepository,
                             OrderItemRepository orderItemRepository,
                             OrderEventPublisher eventPublisher,
                             HotelHoldClient hotelHoldClient,
                             CarHoldClient carHoldClient,
                             BusHoldClient busHoldClient,
                             FlightHoldClient flightHoldClient,
                             @Value("${waylo.flight.seller-organization-id:}") String flightSellerOrganizationId,
                             PaymentEscrowClient paymentEscrowClient,
                             VoucherService voucherService,
                             PricingApplier pricingApplier,
                             CancellationPolicyResolver policyResolver,
                             com.waylo.packagebookingservice.repository.OrderSplitRepository splitRepository,
                             com.waylo.packagebookingservice.repository.OrderSplitShareRepository shareRepository,
                             com.waylo.packagebookingservice.client.CrmClient crmClient,
                             com.waylo.packagebookingservice.client.CheckinClient checkinClient) {
        this.checkinClient = checkinClient;
        this.splitRepository = splitRepository;
        this.shareRepository = shareRepository;
        this.crmClient = crmClient;
        this.policyResolver = policyResolver;
        this.pricingApplier = pricingApplier;
        this.voucherService = voucherService;
        this.orderRepository = orderRepository;
        this.orderItemRepository = orderItemRepository;
        this.eventPublisher = eventPublisher;
        this.hotelHoldClient = hotelHoldClient;
        this.carHoldClient = carHoldClient;
        this.busHoldClient = busHoldClient;
        this.flightHoldClient = flightHoldClient;
        this.flightSellerOrganizationId = flightSellerOrganizationId == null || flightSellerOrganizationId.isBlank()
                ? null : UUID.fromString(flightSellerOrganizationId.trim());
        this.paymentEscrowClient = paymentEscrowClient;
    }

    private static final Logger log = LoggerFactory.getLogger(OrderServiceImpl.class);

    /**
     * Hotel order from a quote. Every monetary/product field is taken from the hotel hold response,
     * the request carries only quoteId + notes. productRef = roomTypeId. supplierOrganizationId = hold.organizationId()
     * (null only for legacy hotels without an organization).
     */
    @Override
    public OrderResponse createHotelOrder(UUID actorUserId, HotelOrderCreateRequest request) {
        requireIdentity(actorUserId);

        List<Order> existing = orderRepository.findByCustomerIdAndQuoteId(actorUserId, request.quoteId());
        if (!existing.isEmpty()) {
            Order prior = existing.get(0);
            if (prior.getStatus() == OrderStatus.CANCELLED || prior.getStatus() == OrderStatus.FAILED || prior.getStatus() == OrderStatus.EXPIRED) {
                throw new BusinessRuleException("QUOTE_ALREADY_USED",
                        "An earlier order for this quote was cancelled, please request a new quote");
            }
            return toResponse(prior, orderItemRepository.findByOrderId(prior.getId()));
        }
        requireOpenOrderRoom(actorUserId); // after the replay: a repeated request for the same quote is not a new order

        UUID orderId = UUID.randomUUID();
        String idempotencyKey = "ho-" + UUID.nameUUIDFromBytes(
                (actorUserId + ":" + request.quoteId()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        String guestFirst = guestName(request.guestFirstName(), "guestFirstName");
        String guestLast = guestName(request.guestLastName(), "guestLastName");
        HotelHoldClient.HoldDto hold = hotelHoldClient.hold(new HotelHoldClient.HoldRequest(
                request.quoteId(), idempotencyKey, actorUserId, orderId)).data();

        try {
            Order order = new Order();
            order.setId(orderId);
            order.setCustomerId(actorUserId);
            order.setCurrency(hold.currency());
            order.setQuoteId(request.quoteId());
            order.setNotes(request.notes());
            PricingApplier.Priced priced = pricingApplier.price("OTEL", hold.organizationId(), hold.totalAmount(),
                    hold.currency(), actorUserId, request.promoCode(), orderId, hold.checkIn());
            order.setTotalAmount(priced.net());
            order.setStatus(OrderStatus.PENDING);
            order.setHoldExpiresAt(hold.expiresAt());
            order = orderRepository.saveAndFlush(order);

            OrderItem item = new OrderItem();
            item.setOrderId(order.getId());
            item.setVertical(OrderItemVertical.HOTEL);
            item.setSupplierOrganizationId(hold.organizationId());
            item.setProductRef(hold.roomTypeId());
            item.setFulfillmentRef(hold.holdId());
            item.setHotelId(hold.hotelId());
            item.setDescription(hotelDescription(hold));
            item.setCheckIn(hold.checkIn());
            item.setCheckOut(hold.checkOut());
            policyResolver.applyHotel(item, hold.cancellationPolicy(), hold.freeCancellationDaysBefore());
            applyGuests(item, hold, guestFirst, guestLast);
            item.setQuantity(1);
            item.setCurrency(hold.currency());
            priced.applyTo(item);
            OrderItem savedItem = orderItemRepository.saveAndFlush(item);

            eventPublisher.publishOrderCreated(new OrderCreatedEvent(
                    order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
            return toResponse(order, List.of(savedItem));
        } catch (RuntimeException e) {
            pricingApplier.release(orderId);
            try {
                hotelHoldClient.release(hold.holdId());
            } catch (RuntimeException releaseFailure) {
                log.error("Could not release hold {} after order save failure; expiry scheduler will reclaim it",
                        hold.holdId(), releaseFailure);
            }
            throw e;
        }
    }

    @Override
    public OrderResponse createCarOrder(UUID actorUserId, CarOrderCreateRequest request) {
        requireIdentity(actorUserId);
        requireOpenOrderRoom(actorUserId);
        UUID orderId = UUID.randomUUID();
        String key = "co-" + UUID.nameUUIDFromBytes((actorUserId + ":" + request.pickupBranchId() + ":" + request.returnBranchId() + ":" + request.pickupAt() + ":" + request.returnAt()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        CarHoldClient.HoldDto hold = carHoldClient.hold(new CarHoldClient.HoldRequest(request.pickupBranchId(), request.returnBranchId(), request.category(), request.transmission(), request.pickupAt(), request.returnAt(), request.driverAge(), actorUserId, key, orderId)).data();
        try {
            Order order = new Order(); order.setId(orderId); order.setCustomerId(actorUserId); order.setCurrency(hold.currency()); PricingApplier.Priced priced = pricingApplier.price("ARAÇ", hold.organizationId(), hold.totalAmount(), hold.currency(), actorUserId, request.promoCode(), orderId, hold.pickupAt().toLocalDate()); order.setTotalAmount(priced.net()); order.setStatus(OrderStatus.PENDING); order.setHoldExpiresAt(hold.expiresAt());
            order = orderRepository.saveAndFlush(order);
            OrderItem item = new OrderItem(); item.setOrderId(order.getId()); item.setVertical(OrderItemVertical.CAR); item.setSupplierOrganizationId(hold.organizationId()); item.setProductRef(hold.pickupBranchId()); item.setReturnBranchId(hold.returnBranchId()); item.setFulfillmentRef(hold.holdId());
            String transmission = "AUTOMATIC".equalsIgnoreCase(hold.transmission()) ? "Otomatik" : "Manuel";
            item.setDescription(hold.exampleModel() + " (" + carCategoryLabel(hold.category()) + ", " + transmission + "), " + hold.chargeableDays() + " gün"); priced.applyTo(item); item.setQuantity(1); item.setCurrency(hold.currency()); item.setPickupAt(hold.pickupAt()); item.setReturnAt(hold.returnAt()); policyResolver.applyConfigured(item);
            OrderItem saved = orderItemRepository.saveAndFlush(item);
            eventPublisher.publishOrderCreated(new OrderCreatedEvent(order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
            return toResponse(order, List.of(saved));
        } catch (RuntimeException e) { pricingApplier.release(orderId); try { carHoldClient.release(hold.holdId()); } catch (RuntimeException releaseFailure) { log.error("Could not release car hold {}", hold.holdId(), releaseFailure); } throw e; }
    }

    /** Bus order: price, route and times come from the bus hold, never from the client. productRef = tripId. */
    @Override
    public OrderResponse createBusOrder(UUID actorUserId, BusOrderCreateRequest request) {
        requireIdentity(actorUserId);
        requireOpenOrderRoom(actorUserId);
        UUID orderId = UUID.randomUUID();
        String seats = request.passengers().stream().map(p -> String.valueOf(p.seatNo())).sorted().collect(java.util.stream.Collectors.joining(","));
        String key = "bo-" + UUID.nameUUIDFromBytes((actorUserId + ":" + request.tripId() + ":" + request.fromSeq() + ":" + request.toSeq() + ":" + seats)
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        List<BusHoldClient.Passenger> passengers = BusPassengerIdentity.toHoldPassengers(request.passengers());
        BusHoldClient.HoldDto hold = busHoldClient.hold(new BusHoldClient.HoldRequest(request.tripId(), request.fromSeq(), request.toSeq(),
                passengers, actorUserId, key, orderId.toString(), request.contactPhone(), request.contactEmail(), request.kvkkConsent())).data();
        try {
            Order order = new Order(); order.setId(orderId); order.setCustomerId(actorUserId); order.setCurrency(hold.currency()); PricingApplier.Priced priced = pricingApplier.price("OTOBÜS", hold.organizationId(), hold.totalAmount(), hold.currency(), actorUserId, request.promoCode(), orderId, hold.boardingAt().toLocalDate()); order.setTotalAmount(priced.net()); order.setStatus(OrderStatus.PENDING); order.setHoldExpiresAt(hold.expiresAt());
            order = orderRepository.saveAndFlush(order);
            OrderItem item = new OrderItem(); item.setOrderId(order.getId()); item.setVertical(OrderItemVertical.BUS); item.setSupplierOrganizationId(hold.organizationId()); item.setProductRef(hold.tripId()); item.setFulfillmentRef(hold.holdId());
            item.setDescription(busDescription(hold)); priced.applyTo(item); item.setQuantity(1); item.setCurrency(hold.currency()); item.setPickupAt(hold.boardingAt()); item.setReturnAt(hold.arrivalAt()); policyResolver.applyConfigured(item);
            item.setBusPassengersJson(busPassengersJson(passengers));
            OrderItem saved = orderItemRepository.saveAndFlush(item);
            eventPublisher.publishOrderCreated(new OrderCreatedEvent(order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
            return toResponse(order, List.of(saved));
        } catch (RuntimeException e) { pricingApplier.release(orderId); try { busHoldClient.release(hold.holdId()); } catch (RuntimeException releaseFailure) { log.error("Could not release bus hold {}", hold.holdId(), releaseFailure); } throw e; }
    }

    /** PERSONA-FIXES 6.4: [{name, seat}] of the bus passengers for the confirmation mail; identity, gender and phone are left out. */
    static String busPassengersJson(List<BusHoldClient.Passenger> passengers) {
        if (passengers == null || passengers.isEmpty()) return null;
        tools.jackson.databind.node.ArrayNode out = PASSENGERS_MAPPER.createArrayNode();
        for (BusHoldClient.Passenger p : passengers) {
            if (p == null || p.name() == null || p.name().isBlank()) continue;
            tools.jackson.databind.node.ObjectNode o = out.addObject().put("name", p.name().trim()).put("seat", String.valueOf(p.seatNo()));
            // DECISIONS-3112 3.1: the guardian's name (never the phone) for the ticket mail; a seat guardian by its passenger name
            String guardian = p.guardianName() != null && !p.guardianName().isBlank() ? p.guardianName().trim()
                    : p.guardianSeatNo() == null ? null : passengers.stream()
                        .filter(g -> g != null && p.guardianSeatNo().equals(g.seatNo()) && g.name() != null)
                        .map(g -> g.name().trim()).findFirst().orElse(null);
            if (guardian != null) o.put("guardian", guardian);
            if (Boolean.TRUE.equals(p.disabled())) o.put("disabled", true); // D129: "Engelli yolcu" is shown with the special request
        }
        return out.isEmpty() ? null : PASSENGERS_MAPPER.writeValueAsString(out);
    }

    static String busDescription(BusHoldClient.HoldDto hold) {
        java.time.LocalDateTime t = hold.boardingAt();
        String when = t == null ? "" : String.format(", %02d.%02d.%d %02d:%02d", t.getDayOfMonth(), t.getMonthValue(), t.getYear(), t.getHour(), t.getMinute());
        String seats = hold.seatNos() == null ? "" : ", koltuk " + hold.seatNos().stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(", "));
        String boarding = hold.fromTerminalName() == null || hold.fromTerminalName().isBlank() ? "" : ", biniş " + hold.fromTerminalName().trim();
        String text = hold.fromCity() + " - " + hold.toCity() + when + boarding + seats;
        return text.length() > 500 ? text.substring(0, 500) : text;
    }

    @Override
    public OrderResponse createFlightOrder(UUID actorUserId, FlightOrderCreateRequest request) {
        requireIdentity(actorUserId);
        if (flightSellerOrganizationId == null) {
            throw new BusinessRuleException("FLIGHT_SELLER_NOT_CONFIGURED",
                    "Flight sales are not open: no seller organization is configured");
        }
        requireOpenOrderRoom(actorUserId);
        PassengerIdentity.Identity identity = identityFor("Passenger 1: ", request.offerId(), request.identityType(),
                request.identityNumber(), request.nationality());
        boolean withSeats = request.seats() != null && !request.seats().isEmpty();
        if (withSeats && !duffelOffer(request.offerId())) throw seatsNotSupported();
        boolean withBags = request.bags() != null && !request.bags().isEmpty();
        boolean withList = request.passengers() != null && !request.passengers().isEmpty();
        if ((withBags || withList) && !duffelOffer(request.offerId())) {
            throw new BusinessRuleException("EXTRAS_NOT_AVAILABLE", "Bu uçuş için ek hizmet sunulmuyor.");
        }
        UUID orderId = UUID.randomUUID();
        String seat = request.seatNumber() == null || request.seatNumber().isBlank() ? "" : request.seatNumber().trim().toUpperCase();
        // one hold per (user, offer, seat, passenger, Duffel seats): a double submit returns the same hold, the order below is new
        String key = "fo-" + UUID.nameUUIDFromBytes((actorUserId + ":" + request.offerId() + ":" + seat + ":"
                + request.passengerFirstName().trim() + ":" + request.passengerLastName().trim()
                + (withSeats ? ":" + com.waylo.packagebookingservice.dto.SeatChoice.key(request.seats()) : "")
                + (withBags ? ":b" + com.waylo.packagebookingservice.dto.BagChoice.key(request.bags()) : "")
                + (withList ? ":n" + request.passengers().stream().map(p -> p.firstName().trim() + "/" + p.lastName().trim())
                        .collect(java.util.stream.Collectors.joining(",")) : ""))
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        FlightHoldClient.PassengerData leadData = new FlightHoldClient.PassengerData(request.passengerGender(),
                request.passengerBirthDate(), request.passengerEmail(), request.passengerPhone(), request.passportNumber(),
                request.passportCountry(), request.passportExpiry());
        FlightHoldClient.HoldDto hold = (withBags || withList)
                ? flightHoldClient.hold(new FlightHoldClient.HoldRequest(request.offerId(),
                        request.passengerFirstName().trim(), request.passengerLastName().trim(), actorUserId, key,
                        orderId.toString(), new FlightHoldClient.PassengerIdentityFields(identity.type(), identity.number(),
                        identity.nationality()), leadData, request.seats(), request.passengers(), request.bags())).data()
                : flightHoldClient.hold(new FlightHoldClient.HoldRequest(request.offerId(),
                seat.isEmpty() ? null : seat, request.passengerFirstName().trim(), request.passengerLastName().trim(),
                actorUserId, key, orderId.toString(), identity.type(), identity.number(), identity.nationality(),
                leadData, request.seats())).data();
        if (!orderItemRepository.findByFulfillmentRef(hold.holdId()).isEmpty()) {
            // idempotent replay of an earlier request: return the order that already owns this hold
            OrderItem prior = orderItemRepository.findByFulfillmentRef(hold.holdId()).get(0);
            Order priorOrder = findOrThrow(prior.getOrderId());
            return toResponse(priorOrder, orderItemRepository.findByOrderId(priorOrder.getId()));
        }
        try {
            Order order = new Order();
            order.setId(orderId);
            order.setCustomerId(actorUserId);
            order.setCurrency(hold.currency());
            PricingApplier.Priced priced = priceHeld("UÇUŞ", flightSellerOrganizationId, hold.totalAmount(),
                    hold.currency(), actorUserId, request.promoCode(), orderId,
                    hold.departureTime().atZone(java.time.ZoneId.of("Europe/Istanbul")).toLocalDate(), hold.isInternational());
            BigDecimal unitFee = pricingApplier.flightServiceFee(); // FLIGHT-AGENT 1.1: per seated passenger, one leg
            BigDecimal fee = unitFee == null ? null : unitFee.multiply(BigDecimal.valueOf(hold.seatedCount()));
            order.setTotalAmount(fee == null ? priced.net() : priced.net().add(fee));
            order.setStatus(OrderStatus.PENDING);
            order.setHoldExpiresAt(hold.expiresAt());
            order = orderRepository.saveAndFlush(order);

            OrderItem item = new OrderItem();
            item.setOrderId(order.getId());
            item.setVertical(OrderItemVertical.FLIGHT);
            item.setSupplierOrganizationId(flightSellerOrganizationId);
            item.setProductRef(UUID.nameUUIDFromBytes(("flight:" + hold.flightNumber()).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            item.setFulfillmentRef(hold.holdId());
            item.setDescription(flightDescription(hold));
            item.setQuantity(1);
            item.setCurrency(hold.currency());
            priced.applyTo(item);
            item.setServiceFeeAmount(fee);
            applyFlight(item, hold);
            applyIdentity(item, identity);
            policyResolver.applyConfigured(item);
            airlineRulesPolicy(item);
            OrderItem saved = orderItemRepository.saveAndFlush(item);
            eventPublisher.publishOrderCreated(new OrderCreatedEvent(order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
            return toResponse(order, List.of(saved));
        } catch (RuntimeException e) {
            pricingApplier.release(orderId);
            try {
                flightHoldClient.release(hold.holdId());
            } catch (RuntimeException releaseFailure) {
                log.error("Could not release flight hold {}; expiry scheduler will reclaim it", hold.holdId(), releaseFailure);
            }
            throw e;
        }
    }

    private static void applyFlight(OrderItem item, FlightHoldClient.HoldDto hold) {
        item.setFlightNumber(hold.flightNumber());
        item.setDepartureAt(hold.departureTime());
        item.setArrivalAt(hold.arrivalTime());
        item.setSeatNumber(hold.seatNumber());
        item.setPassengerFirstName(hold.passengerFirstName());
        item.setPassengerLastName(hold.passengerLastName());
        item.setPnr(hold.pnr());
        item.setTicketNumber(hold.ticketNumber());
        item.setSupplier(hold.supplier());
        if (hold.airline() != null && !hold.airline().isBlank()) item.setAirlineName(hold.airline().trim()); // FLIGHT-AGENT 2
        // DUFFEL-ADAPTER-CONTRACT.md 2.5, 6: itinerary, carrier conditions and the international flag (no FLIGHT KDV)
        item.setInternational(hold.isInternational());
        if (hold.segments() != null && hold.segments().isArray()) item.setFlightSegmentsJson(hold.segments().toString());
        if (hold.conditionsOfCarriageUrl() != null) item.setConditionsOfCarriageUrl(hold.conditionsOfCarriageUrl());
        item.setTestMode(Boolean.TRUE.equals(hold.testMode()));
        String passengers = duffelPassengersJson(hold);
        if (passengers != null) item.setDuffelPassengersJson(passengers);
        // SEAT-MAP-CONTRACT.md 6.3: TRY price of the Duffel seats the airline refused at ticketing
        if (Boolean.TRUE.equals(hold.seatsRefused()) && hold.seatsRefundAmount() != null
                && hold.seatsRefundAmount().signum() > 0) {
            item.setSeatRefundAmount(hold.seatsRefundAmount());
        }
    }

    static final String SEATS_NOT_SUPPORTED_TEXT = "Bu uçuşta koltuk haritasından koltuk seçimi yapılamaz.";

    private static final tools.jackson.databind.json.JsonMapper PASSENGERS_MAPPER =
            tools.jackson.databind.json.JsonMapper.builder().build();

    /**
     * D112 (V27): the Duffel passengers of the hold with their seats and bags, [{index, firstName, lastName, seats: ["12A"],
     * bags: [{kind, maxWeightKg, quantity, price}]}]; null when the hold has no passengers list (INTERNAL, older holds).
     */
    static String duffelPassengersJson(FlightHoldClient.HoldDto hold) {
        if (!"DUFFEL".equals(hold.supplier()) || hold.passengers() == null || !hold.passengers().isArray()
                || hold.passengers().isEmpty()) {
            return null;
        }
        tools.jackson.databind.node.ArrayNode out = PASSENGERS_MAPPER.createArrayNode();
        for (tools.jackson.databind.JsonNode p : hold.passengers()) {
            int index = p.path("index").asInt(0);
            tools.jackson.databind.node.ObjectNode o = out.addObject();
            o.put("index", index);
            o.put("firstName", p.path("firstName").asString(null));
            o.put("lastName", p.path("lastName").asString(null));
            // FLIGHT-CHILDREN-CONTRACT.md 2: ADULT, CHILD or INFANT; infantOf = the adult's index of an infant
            o.put("type", p.path("type").asString("ADULT"));
            FlightParty.putChildAge(o, p.path("birthDate").asString(null));
            if (p.path("infantOf").isNumber()) o.put("infantOf", p.path("infantOf").asInt());
            tools.jackson.databind.node.ArrayNode seats = o.putArray("seats");
            if (hold.seats() != null) {
                for (tools.jackson.databind.JsonNode s : hold.seats()) {
                    if (s.path("passengerIndex").asInt(0) == index && !s.path("designator").isMissingNode()) {
                        seats.add(s.path("designator").asString());
                    }
                }
            }
            tools.jackson.databind.node.ArrayNode bags = o.putArray("bags");
            if (hold.bags() != null) {
                for (tools.jackson.databind.JsonNode b : hold.bags()) {
                    if (b.path("passengerIndex").asInt(0) != index) continue;
                    tools.jackson.databind.node.ObjectNode bag = bags.addObject();
                    bag.put("kind", b.path("kind").asString(null));
                    if (b.path("maxWeightKg").isNumber()) bag.put("maxWeightKg", b.path("maxWeightKg").asInt());
                    else bag.putNull("maxWeightKg");
                    bag.put("quantity", b.path("quantity").asInt(1));
                    if (b.path("price").isNumber()) bag.put("price", b.path("price").decimalValue());
                    else bag.putNull("price");
                }
            }
        }
        return PASSENGERS_MAPPER.writeValueAsString(out);
    }

    private static tools.jackson.databind.JsonNode duffelPassengers(OrderItem item) {
        if (item.getDuffelPassengersJson() == null || item.getDuffelPassengersJson().isBlank()) return null;
        try {
            return PASSENGERS_MAPPER.readTree(item.getDuffelPassengersJson());
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** SEAT-MAP-CONTRACT.md 6.3: seats are for DUFFEL offers; INTERNAL offers keep seatNumber. */
    static BusinessRuleException seatsNotSupported() {
        return new BusinessRuleException("SEATS_NOT_SUPPORTED", SEATS_NOT_SUPPORTED_TEXT);
    }

    /**
     * What the customer gets back for refused seats: the seats' share of the charged item amount (seat x charged / gross,
     * DOWN), the same formula payment-service uses at settle-ticketed. Null when no seat was refused.
     */
    static BigDecimal seatCustomerRefund(OrderItem i) {
        BigDecimal seat = i.getSeatRefundAmount();
        if (seat == null || seat.signum() <= 0) return null;
        BigDecimal charged = i.getSubtotal();
        BigDecimal gross = i.getGrossAmount() != null ? i.getGrossAmount() : charged;
        if (charged == null || gross == null || gross.signum() <= 0) return null;
        BigDecimal r = seat.multiply(charged).divide(gross, 2, java.math.RoundingMode.DOWN);
        return r.min(charged).setScale(2, java.math.RoundingMode.DOWN);
    }

    /** A DUFFEL offer id (DUFFEL-ADAPTER-CONTRACT.md 2.3). */
    static boolean duffelOffer(String offerId) {
        return offerId != null && offerId.trim().startsWith("DFL.");
    }

    /**
     * The passenger identity of a flight item: required (SHGM) for INTERNAL offers, optional for DUFFEL offers where the
     * airline gets the passport through the seat service when the offer needs one.
     */
    static PassengerIdentity.Identity identityFor(String who, String offerId, String type, String number, String nationality) {
        if (duffelOffer(offerId) && blank(type) && blank(number)) return new PassengerIdentity.Identity(null, null, null);
        return PassengerIdentity.normalize(who, type, number, nationality);
    }

    /** Prices one held item; international flights go to pricing with the flag (D93), others as before. */
    private PricingApplier.Priced priceHeld(String vertical, UUID org, BigDecimal gross, String currency, UUID customerId,
                                            String promo, UUID orderId, java.time.LocalDate serviceDate, boolean international) {
        return international
                ? pricingApplier.price(vertical, org, gross, currency, customerId, promo, orderId, serviceDate, true)
                : pricingApplier.price(vertical, org, gross, currency, customerId, promo, orderId, serviceDate);
    }

    /**
     * DUFFEL-ADAPTER-CONTRACT.md 3.5: no Waylo free cancellation (D67/D70) for DUFFEL items, the airline's fare rules apply
     * through the two-step refund quote. Stored as NON_REFUNDABLE so no free-cancellation deadline is shown.
     */
    private static void airlineRulesPolicy(OrderItem item) {
        if (!DUFFEL.equals(item.getSupplier())) return;
        item.setCancellationPolicy("NON_REFUNDABLE");
        item.setCancelFreeHoursBefore(null);
    }

    private static void applyIdentity(OrderItem item, PassengerIdentity.Identity identity) {
        item.setPassengerIdentityType(identity.type());
        item.setPassengerIdentityNumber(identity.number());
        item.setPassengerNationality(identity.nationality());
    }

    static String flightDescription(FlightHoldClient.HoldDto hold) {
        // i6 live 01.01: the hour of the departure airport (Köln 03:05, not the Turkish 05:05), as every other flight line
        String local = hold.segments() != null && hold.segments().isArray() && !hold.segments().isEmpty()
                ? hold.segments().get(0).path("departureLocal").asString(null) : null;
        String when = local != null && local.length() >= 16
                ? local.substring(8, 10) + "." + local.substring(5, 7) + "." + local.substring(0, 4) + " " + local.substring(11, 16)
                : java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").format(hold.departureTime().atZone(VoucherService.DEFAULT_ZONE));
        String seat = hold.seatNumber() == null || hold.seatNumber().isBlank() ? "" : ", koltuk " + hold.seatNumber().trim();
        return hold.flightNumber() + " " + hold.departureAirport() + "-" + hold.arrivalAirport() + ", " + when + seat;
    }

    // ---- package (cart) order: PACKAGE-ORDER-CONTRACT.md ----

    /** One taken hold plus what is needed to price it and to write its order item. */
    private record Held(int itemIndex, OrderItemVertical vertical, String pricingName, UUID supplierOrganizationId, BigDecimal gross,
                        String currency, java.time.LocalDate serviceDate, java.time.Instant expiresAt, UUID holdId, java.util.function.Consumer<OrderItem> fill,
                        boolean international, boolean airlineDeadline) {
        Held(int itemIndex, OrderItemVertical vertical, String pricingName, UUID supplierOrganizationId, BigDecimal gross,
             String currency, java.time.LocalDate serviceDate, java.time.Instant expiresAt, UUID holdId,
             java.util.function.Consumer<OrderItem> fill, boolean international) {
            this(itemIndex, vertical, pricingName, supplierOrganizationId, gross, currency, serviceDate, expiresAt, holdId,
                    fill, international, false);
        }
        Held(int itemIndex, OrderItemVertical vertical, String pricingName, UUID supplierOrganizationId, BigDecimal gross,
             String currency, java.time.LocalDate serviceDate, java.time.Instant expiresAt, UUID holdId, java.util.function.Consumer<OrderItem> fill) {
            this(itemIndex, vertical, pricingName, supplierOrganizationId, gross, currency, serviceDate, expiresAt, holdId, fill, false);
        }
    }

    @Override
    public OrderResponse createPackageOrder(UUID actorUserId, com.waylo.packagebookingservice.dto.PackageOrderCreateRequest request) {
        requireIdentity(actorUserId);
        requireOpenOrderRoom(actorUserId);
        // D118 (CURATED-PACKAGES-CONTRACT.md 4.4): the tag is checked before any hold is taken
        if (request.curatedPackageId() != null && curatedPackageService != null) {
            curatedPackageService.requirePublished(request.curatedPackageId());
        }
        var items = request.items();
        java.util.Map<String, java.util.Set<String>> identitiesByOffer = new java.util.HashMap<>();
        for (int i = 0; i < items.size(); i++) {
            var it = items.get(i);
            boolean duffelList = it.vertical() == OrderItemVertical.FLIGHT && it.flightPassengers() != null
                    && duffelOffer(it.offerId());
            if (it.vertical() == OrderItemVertical.FLIGHT && it.flightPassengers() != null && hasFlatPassenger(it)
                    && !duffelList) {
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i,
                        new IllegalArgumentException("Use either flightPassengers or the single passenger fields"));
            }
            // DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3: a DUFFEL item takes 1..9 adults in flightPassengers, one hold for all
            if (it.vertical() == OrderItemVertical.FLIGHT && it.bags() != null && !it.bags().isEmpty()
                    && !duffelOffer(it.offerId())) {
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, new BusinessRuleException(
                        "EXTRAS_NOT_AVAILABLE", "Bu uçuş için ek hizmet sunulmuyor."));
            }
            if (it.vertical() == OrderItemVertical.FLIGHT && it.seats() != null && !it.seats().isEmpty()
                    && !duffelOffer(it.offerId())) {
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, seatsNotSupported());
            }
            String missing = missingField(it);
            if (missing != null) {
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i,
                        new IllegalArgumentException("Missing field for " + it.vertical() + ": " + missing));
            }
            if (it.vertical() == OrderItemVertical.FLIGHT) {
                try { // reject a bad flight identity, a duplicate identity or seat before any hold is taken
                    // FLIGHT-CHILDREN-CONTRACT.md 2: order adults, children, infants; one infant per adult; no infant seat
                    if (it.flightPassengers() != null && FlightParty.mixed(it.flightPassengers())) {
                        FlightParty.infantOf(it.flightPassengers());
                    }
                    var seen = identitiesByOffer.computeIfAbsent(it.offerId().trim(), k -> new java.util.HashSet<>());
                    if (duffelList) {
                        // identities of DUFFEL passengers are optional; the seat service checks the passenger data
                    } else if (it.flightPassengers() == null) {
                        PassengerIdentity.Identity id = identityFor("Item " + (i + 1) + " (flight passenger): ",
                                it.offerId(), it.identityType(), it.identityNumber(), it.nationality());
                        if (id.number() != null && !seen.add(id.number())) {
                            throw new com.waylo.packagebookingservice.exception.InvalidIdentityException("DUPLICATE_IDENTITY", "Item " + (i + 1)
                                    + " (flight passenger): the same identity number is already used on this flight");
                        }
                    } else {
                        java.util.Set<String> inItem = new java.util.HashSet<>();
                        java.util.Set<String> seats = new java.util.HashSet<>();
                        for (int k = 0; k < it.flightPassengers().size(); k++) {
                            var p = it.flightPassengers().get(k);
                            String who = "Item " + (i + 1) + " passenger " + (k + 1) + ": ";
                            PassengerIdentity.Identity id = PassengerIdentity.normalize(who, p.identityType(),
                                    p.identityNumber(), p.nationality());
                            if (!inItem.add(id.number())) {
                                throw new com.waylo.packagebookingservice.exception.InvalidIdentityException("DUPLICATE_IDENTITY",
                                        who + "the same identity number appears twice in this booking");
                            }
                            if (!seen.add(id.number())) {
                                throw new com.waylo.packagebookingservice.exception.InvalidIdentityException("DUPLICATE_IDENTITY",
                                        who + "the same identity number is already used on this flight");
                            }
                            if (!blank(p.seatNumber()) && !seats.add(p.seatNumber().trim().toUpperCase())) {
                                throw new com.waylo.packagebookingservice.exception.InvalidIdentityException("DUPLICATE_SEAT",
                                        who + "seat " + p.seatNumber().trim().toUpperCase() + " is chosen twice");
                            }
                        }
                    }
                } catch (RuntimeException e) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, e);
                }
            }
        }
        UUID orderId = UUID.randomUUID();
        List<Held> holds = new java.util.ArrayList<>();
        java.util.Map<UUID, Integer> paxByHold = new java.util.HashMap<>();
        try {
            for (int i = 0; i < items.size(); i++) {
                var it = items.get(i);
                if (it.vertical() == OrderItemVertical.FLIGHT && it.flightPassengers() != null && duffelOffer(it.offerId())) {
                    try {
                        Held h = takeHold(actorUserId, orderId, i, it);
                        holds.add(h);
                        // service fee per seated passenger: infants on a lap pay none (FLIGHT-CHILDREN-CONTRACT.md 2)
                        paxByHold.put(h.holdId(), (int) it.flightPassengers().stream().filter(p -> !p.infant()).count());
                    } catch (RuntimeException e) {
                        throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, e);
                    }
                    continue;
                }
                if (it.vertical() == OrderItemVertical.FLIGHT && it.flightPassengers() != null) {
                    // one hold and one order item per seated passenger, in list order; infants (FLIGHT-CHILDREN-CONTRACT.md
                    // 2) take no seat and no hold and are recorded on their adult's item
                    var list = it.flightPassengers();
                    boolean mixed = FlightParty.mixed(list);
                    java.util.Map<Integer, Integer> heldAt = new java.util.HashMap<>();
                    for (int k = 0; k < list.size(); k++) {
                        if (list.get(k).infant()) continue;
                        try {
                            heldAt.put(k, holds.size());
                            holds.add(takeFlightPassengerHold(actorUserId, orderId, i, k, it.offerId(), list.get(k)));
                        } catch (RuntimeException e) {
                            throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, "passenger " + (k + 1), e);
                        }
                    }
                    if (mixed) {
                        try {
                            FlightParty.checkAges(list, holds.get(heldAt.get(0)).serviceDate());
                        } catch (RuntimeException e) {
                            throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, e);
                        }
                        List<Integer> infantOf = FlightParty.infantOf(list);
                        for (java.util.Map.Entry<Integer, Integer> e : heldAt.entrySet()) {
                            int k = e.getKey();
                            String json = internalPassengersJson(list, k, infantOf);
                            Held h = holds.get(e.getValue());
                            holds.set(e.getValue(), new Held(h.itemIndex(), h.vertical(), h.pricingName(),
                                    h.supplierOrganizationId(), h.gross(), h.currency(), h.serviceDate(), h.expiresAt(),
                                    h.holdId(), h.fill().andThen(item -> item.setDuffelPassengersJson(json)),
                                    h.international(), h.airlineDeadline()));
                        }
                    }
                    continue;
                }
                try {
                    holds.add(takeHold(actorUserId, orderId, i, it));
                } catch (RuntimeException e) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(i, e);
                }
            }
            String currency = holds.get(0).currency();
            extendToPaymentWindow(holds);
            for (int i = 1; i < holds.size(); i++) {
                if (!currency.equals(holds.get(i).currency())) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(holds.get(i).itemIndex(), new BusinessRuleException(
                            "CURRENCY_MISMATCH", "Item currency " + holds.get(i).currency() + " does not match " + currency));
                }
            }
            List<PricingApplier.Priced> priced = priceAll(actorUserId, orderId, request.promoCode(), holds);
            // LOYALTY-CONTRACT.md 3.3/3.4: points become a PLATFORM-funded "Puan indirimi" spread over the items; crm reserves them
            int loyaltyPoints = request.loyaltyPoints() == null ? 0 : request.loyaltyPoints();
            List<LoyaltySplit.Share> loyaltyShares = LoyaltySplit.split(priced, 0);
            if (loyaltyPoints > 0) {
                pricingApplier.holdLoyalty(actorUserId, orderId, loyaltyPoints, LoyaltySplit.eligibleTotal(priced), currency);
                loyaltyShares = LoyaltySplit.split(priced, loyaltyPoints);
                List<PricingApplier.Priced> withPoints = new java.util.ArrayList<>();
                for (int i = 0; i < priced.size(); i++) withPoints.add(LoyaltySplit.apply(priced.get(i), loyaltyShares.get(i)));
                priced = withPoints;
            }
            // FLIGHT-AGENT 1.1: the service fee counts per passenger (INTERNAL: one hold per passenger; DUFFEL: one hold
            // for all adults, DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3)
            BigDecimal flightFee = holds.stream().anyMatch(h -> h.vertical() == OrderItemVertical.FLIGHT)
                    ? pricingApplier.flightServiceFee() : null;
            BigDecimal fees = flightFee == null ? BigDecimal.ZERO
                    : flightFee.multiply(BigDecimal.valueOf(holds.stream().filter(h -> h.vertical() == OrderItemVertical.FLIGHT)
                            .mapToLong(h -> paxByHold.getOrDefault(h.holdId(), 1)).sum()));

            Order order = new Order();
            order.setId(orderId);
            order.setCustomerId(actorUserId);
            order.setCurrency(currency);
            order.setNotes(request.notes());
            order.setCuratedPackageId(request.curatedPackageId());
            order.setTotalAmount(priced.stream().map(PricingApplier.Priced::net).reduce(BigDecimal.ZERO, BigDecimal::add).add(fees));
            order.setStatus(OrderStatus.PENDING);
            order.setHoldExpiresAt(holds.stream().map(Held::expiresAt).min(java.util.Comparator.naturalOrder()).orElse(null));
            order = orderRepository.saveAndFlush(order);
            List<OrderItem> saved = new java.util.ArrayList<>();
            for (int i = 0; i < holds.size(); i++) {
                Held h = holds.get(i);
                OrderItem item = new OrderItem();
                item.setOrderId(order.getId());
                item.setVertical(h.vertical());
                item.setSupplierOrganizationId(h.supplierOrganizationId());
                item.setFulfillmentRef(h.holdId());
                item.setQuantity(1);
                item.setCurrency(h.currency());
                h.fill().accept(item);
                priced.get(i).applyTo(item);
                if (loyaltyShares.get(i).points() > 0) item.setLoyaltyPoints(loyaltyShares.get(i).points());
                if (h.vertical() == OrderItemVertical.FLIGHT) {
                    item.setServiceFeeAmount(flightFee == null ? null
                            : flightFee.multiply(BigDecimal.valueOf(paxByHold.getOrDefault(h.holdId(), 1))));
                }
                saved.add(orderItemRepository.saveAndFlush(item));
            }
            eventPublisher.publishOrderCreated(new OrderCreatedEvent(
                    order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
            return toResponse(order, saved);
        } catch (RuntimeException e) {
            pricingApplier.release(orderId);
            for (Held h : holds) releaseHoldQuietly(h.vertical(), h.holdId());
            throw e;
        }
    }

    /**
     * UX-FIXES-CONTRACT 6: a hotel hold is capped at its quote expiry, and the quote was created when the item went into
     * the cart, so the cart order could start with only minutes left. Every hold is extended to now + 15 minutes; a hold
     * that is gone fails the checkout with 409 CART_ITEM_EXPIRED instead of creating an order that dies in seconds.
     */
    static final java.time.Duration PAYMENT_WINDOW = java.time.Duration.ofMinutes(15);

    /** PERSONA-FIXES-CONTRACT 7.1: the least time a hold that cannot be extended must still have at checkout. */
    static final java.time.Duration MIN_LEFT_AT_CHECKOUT = java.time.Duration.ofMinutes(3);

    private void extendToPaymentWindow(List<Held> holds) {
        java.time.Instant now = java.time.Instant.now();
        java.time.Instant until = now.plus(PAYMENT_WINDOW);
        for (int i = 0; i < holds.size(); i++) {
            Held h = holds.get(i);
            if (!h.expiresAt().isBefore(until)) continue;
            if (h.airlineDeadline()) {
                // PERSONA-FIXES-CONTRACT 7.1: a DUFFEL hold follows the airline's deadline and is never extended
                if (h.expiresAt().isBefore(now.plus(MIN_LEFT_AT_CHECKOUT))) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(h.itemIndex(),
                            new com.waylo.packagebookingservice.exception.SplitException(409, "CART_ITEM_EXPIRED",
                                    "The FLIGHT item expired before checkout, add it to the cart again"));
                }
                continue;
            }
            try {
                switch (h.vertical()) {
                    case HOTEL -> hotelHoldClient.extend(h.holdId(), new HotelHoldClient.ExtendRequest(until));
                    case CAR -> carHoldClient.extend(h.holdId(), new CarHoldClient.ExtendRequest(until));
                    case BUS -> busHoldClient.extend(h.holdId(), new BusHoldClient.ExtendRequest(until));
                    case FLIGHT -> flightHoldClient.extend(h.holdId(), new FlightHoldClient.ExtendRequest(until));
                    case TOUR -> tours().extend(h.holdId(), until);
                }
            } catch (RuntimeException e) {
                // the hold clients' own decoders (client/*HoldFeignConfig) turn 404/409/422 into *RejectedException;
                // a gone or expired hold is CART_ITEM_EXPIRED, everything else (outages) keeps its own answer
                if (holdGone(e)) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(h.itemIndex(),
                            new com.waylo.packagebookingservice.exception.SplitException(409, "CART_ITEM_EXPIRED",
                                    "The " + h.vertical() + " item expired before checkout, add it to the cart again"));
                }
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(h.itemIndex(), outage(h.vertical(), e));
            }
            holds.set(i, new Held(h.itemIndex(), h.vertical(), h.pricingName(), h.supplierOrganizationId(), h.gross(),
                    h.currency(), h.serviceDate(), until, h.holdId(), h.fill(), h.international()));
        }
    }

    /** A failed extend that is not a business answer is an outage: 503 for every vertical (the hotel's exception type). */
    private static RuntimeException outage(OrderItemVertical v, RuntimeException e) {
        boolean business = e instanceof com.waylo.packagebookingservice.exception.HotelRejectedException
                || e instanceof com.waylo.packagebookingservice.exception.CarRejectedException
                || e instanceof com.waylo.packagebookingservice.exception.BusRejectedException
                || e instanceof com.waylo.packagebookingservice.exception.FlightRejectedException
                || e instanceof com.waylo.packagebookingservice.exception.HotelUnavailableException
                || e instanceof com.waylo.packagebookingservice.tour.TourException;
        return business ? e : new com.waylo.packagebookingservice.exception.HotelUnavailableException(
                "The " + v + " service could not extend the hold", e);
    }

    /** PERSONA-FIXES-CONTRACT 7.1: a hold extend answered 404, 409 or 422 (hold gone, expired or not extendable). */
    static boolean holdGone(RuntimeException e) {
        int s = e instanceof com.waylo.packagebookingservice.exception.HotelRejectedException x ? x.getHotelStatus()
                : e instanceof com.waylo.packagebookingservice.exception.CarRejectedException x ? x.getCarStatus()
                : e instanceof com.waylo.packagebookingservice.exception.BusRejectedException x ? x.getBusStatus()
                : e instanceof com.waylo.packagebookingservice.exception.FlightRejectedException x ? x.getFlightStatus()
                : e instanceof com.waylo.packagebookingservice.tour.TourException x ? x.getStatus()
                : e instanceof feign.FeignException x ? x.status() : -1;
        return s == 404 || s == 409 || s == 422;
    }

    /** Promo applies once, on the first item that accepts it (PACKAGE-ORDER-CONTRACT.md section 3). */
    private List<PricingApplier.Priced> priceAll(UUID customerId, UUID orderId, String promoCode, List<Held> holds) {
        String promo = promoCode == null || promoCode.isBlank() ? null : promoCode.trim();
        RuntimeException firstInvalid = null;
        List<PricingApplier.Priced> out = new java.util.ArrayList<>();
        for (int i = 0; i < holds.size(); i++) {
            Held h = holds.get(i);
            try {
                PricingApplier.Priced p = priceHeld(h.pricingName(), h.supplierOrganizationId(), h.gross(),
                        h.currency(), customerId, promo, orderId, h.serviceDate(), h.international());
                if (promo != null) promo = null; // consumed: pricing-service allows one reservation per order
                out.add(p);
            } catch (BusinessRuleException e) {
                if (promo == null || !"PROMO_CODE_INVALID".equals(e.getRuleCode())) {
                    throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(h.itemIndex(), e);
                }
                if (firstInvalid == null) firstInvalid = e;
                out.add(pricingApplier.price(h.pricingName(), h.supplierOrganizationId(), h.gross(),
                        h.currency(), customerId, null, orderId, h.serviceDate()));
            } catch (com.waylo.packagebookingservice.exception.PricingUnavailableException e) {
                throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(h.itemIndex(), e);
            }
        }
        if (promo != null) {
            throw new com.waylo.packagebookingservice.exception.PackageItemFailedException(0, firstInvalid);
        }
        return out;
    }

    private static String missingField(com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item i) {
        return switch (i.vertical()) {
            case HOTEL -> i.quoteId() == null ? "quoteId" : null;
            case CAR -> i.pickupBranchId() == null ? "pickupBranchId" : i.returnBranchId() == null ? "returnBranchId"
                    : blank(i.category()) ? "category" : blank(i.transmission()) ? "transmission"
                    : i.pickupAt() == null ? "pickupAt" : i.returnAt() == null ? "returnAt"
                    : i.driverAge() == null ? "driverAge" : null;
            case FLIGHT -> blank(i.offerId()) ? "offerId" : i.flightPassengers() != null ? null
                    : blank(i.passengerFirstName()) ? "passengerFirstName"
                    : blank(i.passengerLastName()) ? "passengerLastName" : null;
            case BUS -> i.tripId() == null ? "tripId" : i.fromSeq() == null ? "fromSeq" : i.toSeq() == null ? "toSeq"
                    : i.passengers() == null || i.passengers().isEmpty() ? "passengers" : null;
            case TOUR -> i.tour() == null || i.tour().departureId() == null ? "tour.departureId"
                    : i.tour().travellers() == null || i.tour().travellers().isEmpty() ? "tour.travellers" : null;
        };
    }

    private static boolean blank(String s) { return s == null || s.isBlank(); }

    private static boolean hasFlatPassenger(com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item i) {
        return !blank(i.passengerFirstName()) || !blank(i.passengerLastName()) || !blank(i.identityType())
                || !blank(i.identityNumber()) || !blank(i.nationality()) || !blank(i.seatNumber());
    }

    /**
     * INTERNAL item of seated passenger {@code k} of a mixed party (FLIGHT-CHILDREN-CONTRACT.md 2, 3): [{index 0, that
     * passenger with its type}, {index 1, its infant: type INFANT, infantOf 0, masked identity}], the V27 passengers
     * column the order detail shows; the infant has no hold of its own.
     */
    static String internalPassengersJson(List<com.waylo.packagebookingservice.dto.FlightPassenger> list, int k,
                                         List<Integer> infantOf) {
        tools.jackson.databind.node.ArrayNode out = PASSENGERS_MAPPER.createArrayNode();
        var p = list.get(k);
        tools.jackson.databind.node.ObjectNode o = out.addObject();
        o.put("index", 0);
        o.put("firstName", p.firstName().trim());
        o.put("lastName", p.lastName().trim());
        o.put("type", p.typeOrAdult());
        FlightParty.putChildAge(o, p.birthDate() == null ? null : p.birthDate().toString());
        o.putArray("seats");
        o.putArray("bags");
        for (int j = 0; j < list.size(); j++) {
            if (infantOf.get(j) == null || infantOf.get(j) != k) continue;
            var infant = list.get(j);
            PassengerIdentity.Identity id = PassengerIdentity.normalize("Passenger " + (j + 1) + ": ",
                    infant.identityType(), infant.identityNumber(), infant.nationality());
            tools.jackson.databind.node.ObjectNode b = out.addObject();
            b.put("index", 1);
            b.put("firstName", infant.firstName().trim());
            b.put("lastName", infant.lastName().trim());
            b.put("type", FlightParty.INFANT);
            FlightParty.putChildAge(b, infant.birthDate() == null ? null : infant.birthDate().toString());
            b.put("infantOf", 0);
            b.put("identityType", id.type());
            b.put("identityNumber", PassengerIdentity.mask(id.type(), id.number()));
            if (infant.birthDate() != null) b.put("birthDate", infant.birthDate().toString());
            b.putArray("seats");
            b.putArray("bags");
        }
        return PASSENGERS_MAPPER.writeValueAsString(out);
    }

    /** Hold for passenger {@code k} of a FLIGHT item with flightPassengers; key per item and passenger. */
    private Held takeFlightPassengerHold(UUID user, UUID orderId, int index, int k, String offerId,
                                         com.waylo.packagebookingservice.dto.FlightPassenger p) {
        String key = "pk-" + UUID.nameUUIDFromBytes((orderId + ":" + index + ":p" + k).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        String seat = blank(p.seatNumber()) ? null : p.seatNumber().trim().toUpperCase();
        PassengerIdentity.Identity identity = PassengerIdentity.normalize("Item " + (index + 1) + " passenger " + (k + 1) + ": ",
                p.identityType(), p.identityNumber(), p.nationality());
        return flightHeld(user, orderId, index, key, offerId, seat, p.firstName().trim(), p.lastName().trim(), identity,
                FlightHoldClient.PassengerData.NONE, null, p.typeOrAdult());
    }

    private Held flightHeld(UUID user, UUID orderId, int index, String key, String offerId, String seat, String firstName,
                            String lastName, PassengerIdentity.Identity identity, FlightHoldClient.PassengerData passenger,
                            List<com.waylo.packagebookingservice.dto.SeatChoice> seats) {
        return flightHeld(user, orderId, index, key, offerId, seat, firstName, lastName, identity, passenger, seats, null);
    }

    /** passengerType ADULT | CHILD of a passenger-list hold (FLIGHT-CHILDREN-CONTRACT.md 8), null for the flat fields. */
    private Held flightHeld(UUID user, UUID orderId, int index, String key, String offerId, String seat, String firstName,
                            String lastName, PassengerIdentity.Identity identity, FlightHoldClient.PassengerData passenger,
                            List<com.waylo.packagebookingservice.dto.SeatChoice> seats, String passengerType) {
        if (flightSellerOrganizationId == null) {
            throw new BusinessRuleException("FLIGHT_SELLER_NOT_CONFIGURED",
                    "Flight sales are not open: no seller organization is configured");
        }
        var request = new FlightHoldClient.HoldRequest(offerId, seat, firstName, lastName, user, key,
                orderId.toString(), identity.type(), identity.number(), identity.nationality(), passenger, seats);
        var hold = flightHoldClient.hold(passengerType == null ? request : request.withPassengerType(passengerType)).data();
        return new Held(index, OrderItemVertical.FLIGHT, "UÇUŞ", flightSellerOrganizationId, hold.totalAmount(), hold.currency(),
                hold.departureTime().atZone(java.time.ZoneId.of("Europe/Istanbul")).toLocalDate(),
                hold.expiresAt(), hold.holdId(), item -> {
                    item.setProductRef(UUID.nameUUIDFromBytes(("flight:" + hold.flightNumber()).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
                    item.setDescription(flightDescription(hold));
                    applyFlight(item, hold);
                    applyIdentity(item, identity);
                    policyResolver.applyConfigured(item);
                    airlineRulesPolicy(item);
                }, hold.isInternational(), DUFFEL.equals(hold.supplier()));
    }

    /**
     * A DUFFEL item with flightPassengers (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3): one hold for every adult. One adult
     * with the flat fields keeps today's request (flightPassengers [{firstName, lastName}] only names the lead); else
     * the list goes to the seat service and the flat fields default to the lead's.
     */
    private Held duffelFlightHeld(UUID user, UUID orderId, int index, String key,
                                  com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item r) {
        var list = r.flightPassengers();
        var lead = list.get(0);
        // live 31.12: the web and app carts send one adult as flightPassengers [{firstName, lastName}] plus the flat
        // passenger fields without passengerFirstName; the flat fields still carry that adult's data
        boolean flatOne = list.size() == 1 && r.passengerBirthDate() != null;
        String first = blank(r.passengerFirstName()) ? lead.firstName().trim() : r.passengerFirstName().trim();
        String last = blank(r.passengerLastName()) ? lead.lastName().trim() : r.passengerLastName().trim();
        PassengerIdentity.Identity identity = identityFor("Item " + (index + 1) + " (flight passenger): ",
                r.offerId(), r.identityType(), r.identityNumber(), r.nationality());
        FlightHoldClient.PassengerData data = flatOne
                ? new FlightHoldClient.PassengerData(r.passengerGender(), r.passengerBirthDate(), r.passengerEmail(),
                        r.passengerPhone(), r.passportNumber(), r.passportCountry(), r.passportExpiry())
                : new FlightHoldClient.PassengerData(lead.gender(), lead.birthDate(),
                        blank(r.passengerEmail()) ? lead.email() : r.passengerEmail(),
                        blank(r.passengerPhone()) ? lead.phone() : r.passengerPhone(),
                        lead.passportNumber(), lead.passportCountry(), lead.passportExpiry());
        List<com.waylo.packagebookingservice.dto.DuffelPassenger> passengers = flatOne ? null
                : list.stream().map(com.waylo.packagebookingservice.dto.FlightPassenger::toDuffel).toList();
        return duffelHeld(user, orderId, index, key, r.offerId(), first, last, identity, data, r.seats(), passengers,
                r.bags());
    }

    private Held duffelHeld(UUID user, UUID orderId, int index, String key, String offerId, String firstName,
                            String lastName, PassengerIdentity.Identity identity, FlightHoldClient.PassengerData lead,
                            List<com.waylo.packagebookingservice.dto.SeatChoice> seats,
                            List<com.waylo.packagebookingservice.dto.DuffelPassenger> passengers,
                            List<com.waylo.packagebookingservice.dto.BagChoice> bags) {
        if (flightSellerOrganizationId == null) {
            throw new BusinessRuleException("FLIGHT_SELLER_NOT_CONFIGURED",
                    "Flight sales are not open: no seller organization is configured");
        }
        var hold = flightHoldClient.hold(new FlightHoldClient.HoldRequest(offerId, firstName, lastName, user, key,
                orderId.toString(), new FlightHoldClient.PassengerIdentityFields(identity.type(), identity.number(),
                identity.nationality()), lead, seats, passengers, bags)).data();
        return new Held(index, OrderItemVertical.FLIGHT, "UÇUŞ", flightSellerOrganizationId, hold.totalAmount(), hold.currency(),
                hold.departureTime().atZone(java.time.ZoneId.of("Europe/Istanbul")).toLocalDate(),
                hold.expiresAt(), hold.holdId(), item -> {
                    item.setProductRef(UUID.nameUUIDFromBytes(("flight:" + hold.flightNumber()).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
                    item.setDescription(flightDescription(hold));
                    applyFlight(item, hold);
                    applyIdentity(item, identity);
                    policyResolver.applyConfigured(item);
                    airlineRulesPolicy(item);
                }, hold.isInternational(), DUFFEL.equals(hold.supplier()));
    }

    private Held takeHold(UUID user, UUID orderId, int index, com.waylo.packagebookingservice.dto.PackageOrderCreateRequest.Item r) {
        String key = "pk-" + UUID.nameUUIDFromBytes((orderId + ":" + index).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        switch (r.vertical()) {
            case HOTEL -> {
                String guestFirst = guestName(r.guestFirstName(), "guestFirstName");
                String guestLast = guestName(r.guestLastName(), "guestLastName");
                var hold = hotelHoldClient.hold(new HotelHoldClient.HoldRequest(r.quoteId(), key, user, orderId)).data();
                return new Held(index, OrderItemVertical.HOTEL, "OTEL", hold.organizationId(), hold.totalAmount(), hold.currency(),
                        hold.checkIn(), hold.expiresAt(), hold.holdId(), item -> {
                            item.setProductRef(hold.roomTypeId());
                            item.setHotelId(hold.hotelId());
                            item.setDescription(hotelDescription(hold));
                            item.setCheckIn(hold.checkIn());
                            item.setCheckOut(hold.checkOut());
                            policyResolver.applyHotel(item, hold.cancellationPolicy(), hold.freeCancellationDaysBefore());
                            applyGuests(item, hold, guestFirst, guestLast);
                        });
            }
            case CAR -> {
                var hold = carHoldClient.hold(new CarHoldClient.HoldRequest(r.pickupBranchId(), r.returnBranchId(), r.category(),
                        r.transmission(), r.pickupAt(), r.returnAt(), r.driverAge(), user, key, orderId)).data();
                return new Held(index, OrderItemVertical.CAR, "ARAÇ", hold.organizationId(), hold.totalAmount(), hold.currency(),
                        hold.pickupAt().toLocalDate(), hold.expiresAt(), hold.holdId(), item -> {
                            item.setProductRef(hold.pickupBranchId());
                            item.setReturnBranchId(hold.returnBranchId());
                            String transmission = "AUTOMATIC".equalsIgnoreCase(hold.transmission()) ? "Otomatik" : "Manuel";
                            item.setDescription(hold.exampleModel() + " (" + carCategoryLabel(hold.category()) + ", " + transmission
                                    + "), " + hold.chargeableDays() + " gün");
                            item.setPickupAt(hold.pickupAt());
                            item.setReturnAt(hold.returnAt());
                            policyResolver.applyConfigured(item);
                        });
            }
            case BUS -> {
                List<BusHoldClient.Passenger> passengers = BusPassengerIdentity.toHoldPassengers(r.passengers());
                var hold = busHoldClient.hold(new BusHoldClient.HoldRequest(r.tripId(), r.fromSeq(), r.toSeq(), passengers, user,
                        key, orderId.toString(), r.contactPhone(), r.contactEmail(), r.kvkkConsent())).data();
                return new Held(index, OrderItemVertical.BUS, "OTOBÜS", hold.organizationId(), hold.totalAmount(), hold.currency(),
                        hold.boardingAt().toLocalDate(), hold.expiresAt(), hold.holdId(), item -> {
                            item.setProductRef(hold.tripId());
                            item.setDescription(busDescription(hold));
                            item.setPickupAt(hold.boardingAt());
                            item.setReturnAt(hold.arrivalAt());
                            policyResolver.applyConfigured(item);
                            item.setBusPassengersJson(busPassengersJson(passengers));
                        });
            }
            case FLIGHT -> {
                if (flightSellerOrganizationId == null) {
                    throw new BusinessRuleException("FLIGHT_SELLER_NOT_CONFIGURED",
                            "Flight sales are not open: no seller organization is configured");
                }
                String seat = blank(r.seatNumber()) ? null : r.seatNumber().trim().toUpperCase();
                if (r.flightPassengers() != null && duffelOffer(r.offerId())) {
                    return duffelFlightHeld(user, orderId, index, key, r);
                }
                PassengerIdentity.Identity identity = identityFor("Item " + (index + 1) + " (flight passenger): ",
                        r.offerId(), r.identityType(), r.identityNumber(), r.nationality());
                if (duffelOffer(r.offerId()) && r.bags() != null && !r.bags().isEmpty()) {
                    return duffelHeld(user, orderId, index, key, r.offerId(), r.passengerFirstName().trim(),
                            r.passengerLastName().trim(), identity, new FlightHoldClient.PassengerData(r.passengerGender(),
                                    r.passengerBirthDate(), r.passengerEmail(), r.passengerPhone(), r.passportNumber(),
                                    r.passportCountry(), r.passportExpiry()), r.seats(), null, r.bags());
                }
                return flightHeld(user, orderId, index, key, r.offerId(), seat, r.passengerFirstName().trim(),
                        r.passengerLastName().trim(), identity, new FlightHoldClient.PassengerData(r.passengerGender(),
                                r.passengerBirthDate(), r.passengerEmail(), r.passengerPhone(), r.passportNumber(),
                                r.passportCountry(), r.passportExpiry()), r.seats());
            }
            case TOUR -> {
                var t = r.tour();
                var hold = tours().hold(new com.waylo.packagebookingservice.tour.TourHoldService.HoldRequest(t.departureId(),
                        t.travellers(), t.singleRooms() == null ? 0 : t.singleRooms(), user, orderId, key, r.contactPhone(),
                        r.contactEmail()));
                return new Held(index, OrderItemVertical.TOUR, "TUR", hold.organizationId(), hold.total(), hold.currency(),
                        hold.startAt().toLocalDate(), hold.expiresAt(), hold.holdId(), item -> {
                            item.setProductRef(hold.departureId());
                            item.setDescription(hold.description());
                            item.setPickupAt(hold.startAt());
                            item.setReturnAt(hold.endAt());
                            item.setAdults(hold.adults());
                            item.setChildrenCount(hold.children());
                            item.setTourPassengersJson(hold.mailPassengersJson());
                            item.setTourId(hold.tourId());
                            item.setTourAgencyName(hold.agencyName());
                            item.setTourTursabNumber(hold.tursabNumber());
                            item.setTourMeetingPoint(hold.meetingPoint());
                            item.setTourSaleJson(hold.saleJson());
                            policyResolver.applyTour(item, hold.freeCancelDays());
                        });
            }
        }
        throw new IllegalStateException("unreachable");
    }

    private void releaseHoldQuietly(OrderItemVertical vertical, UUID holdId) {
        try {
            switch (vertical) {
                case HOTEL -> hotelHoldClient.release(holdId);
                case CAR -> carHoldClient.release(holdId);
                case BUS -> busHoldClient.release(holdId);
                case FLIGHT -> flightHoldClient.release(holdId);
                case TOUR -> tours().release(holdId);
            }
        } catch (RuntimeException e) {
            log.error("Could not release {} hold {}; expiry scheduler will reclaim it", vertical, holdId, e);
        }
    }

    @Override
    public OrderResponse create(UUID actorUserId, OrderCreateRequest request) {
        requireIdentity(actorUserId);
        requireOpenOrderRoom(actorUserId);
        if (!actorUserId.equals(request.customerId())) {
            throw new AccessDeniedException("Cannot create an order on behalf of another customer");
        }

        List<OrderItemCreateRequest> itemRequests = request.items();
        for (OrderItemCreateRequest item : itemRequests) {
            if (item.vertical() == OrderItemVertical.HOTEL) {
                throw new BusinessRuleException("USE_QUOTE_ENDPOINT",
                        "Hotel orders must be created from a quote via POST /api/orders/hotel");
            }
        }
        for (OrderItemCreateRequest item : itemRequests) {
            if (!item.currency().equals(request.currency())) {
                throw new BusinessRuleException("CURRENCY_MISMATCH",
                        "Item currency " + item.currency() + " does not match order currency " + request.currency());
            }
        }

        BigDecimal totalAmount = itemRequests.stream()
                .map(i -> i.unitAmount().multiply(BigDecimal.valueOf(i.quantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Order order = new Order();
        order.setCustomerId(request.customerId());
        order.setCurrency(request.currency());
        order.setQuoteId(request.quoteId());
        order.setNotes(request.notes());
        order.setTotalAmount(totalAmount);
        order.setStatus(OrderStatus.PENDING);
        order = orderRepository.save(order);

        List<OrderItem> savedItems = new java.util.ArrayList<>();
        for (OrderItemCreateRequest itemRequest : itemRequests) {
            OrderItem item = new OrderItem();
            item.setOrderId(order.getId());
            item.setVertical(itemRequest.vertical());
            item.setSupplierOrganizationId(itemRequest.supplierOrganizationId());
            item.setProductRef(itemRequest.productRef());
            item.setDescription(itemRequest.description());
            item.setUnitAmount(itemRequest.unitAmount());
            item.setQuantity(itemRequest.quantity());
            item.setCurrency(itemRequest.currency());
            savedItems.add(orderItemRepository.save(item));
        }

        eventPublisher.publishOrderCreated(new OrderCreatedEvent(
                order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));

        return toResponse(order, savedItems);
    }

    @Override
    @Transactional(readOnly = true)
    public OrderResponse getById(UUID actorUserId, UUID orderId) {
        requireIdentity(actorUserId);
        Order order = findOrThrow(orderId);
        if (order.getCustomerId().equals(actorUserId)) return toResponse(order, orderItemRepository.findByOrderId(order.getId()));
        requireOwnerOrSplitParticipant(actorUserId, order);
        return toResponse(order, orderItemRepository.findByOrderId(order.getId()))
                .asShared(ownerNames(List.of(order.getCustomerId())).get(order.getCustomerId()));
    }

    /** SPLIT-BILL-CONTRACT.md section 2: a participant with an ACCEPTED or PAID share may read the order and its vouchers. */
    private void requireOwnerOrSplitParticipant(UUID actorUserId, Order order) {
        if (order.getCustomerId().equals(actorUserId)) return;
        if (!shareRepository.existsByOrderIdAndParticipantIdAndStatusIn(order.getId(), actorUserId, SplitService.visibleStatuses())) {
            requireOwner(actorUserId, order);
        }
    }

    /** Best effort crm display names (null values when crm is down). */
    private java.util.Map<UUID, String> ownerNames(java.util.Collection<UUID> ids) {
        java.util.Map<UUID, String> out = new java.util.HashMap<>();
        if (ids.isEmpty()) return out;
        try {
            var env = crmClient.displayNames(ids.stream().map(UUID::toString).distinct().collect(java.util.stream.Collectors.joining(",")));
            if (env != null && env.data() != null) env.data().forEach((k, v) -> out.put(UUID.fromString(k), v));
        } catch (RuntimeException e) {
            log.warn("Display names unavailable: {}", e.getMessage());
        }
        return out;
    }

    private boolean splitOpen(UUID orderId) {
        return splitRepository.existsByOrderIdAndStatus(orderId, com.waylo.packagebookingservice.domain.SplitStatus.OPEN);
    }

    @Override
    @Transactional(readOnly = true)
    public List<VoucherResponse> getVouchers(UUID actorUserId, UUID orderId) {
        requireIdentity(actorUserId);
        Order order = findOrThrow(orderId);
        requireOwnerOrSplitParticipant(actorUserId, order);
        return voucherService.listForOrder(orderId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<OrderResponse> listOwn(UUID actorUserId) {
        requireIdentity(actorUserId);
        List<Order> own = orderRepository.findByCustomerIdOrderByCreatedAtDesc(actorUserId);
        java.util.Set<UUID> splitIds = splitRepository.findAllById(own.stream().map(Order::getId).toList()).stream()
                .map(com.waylo.packagebookingservice.domain.OrderSplit::getOrderId).collect(java.util.stream.Collectors.toSet());
        List<OrderResponse> out = new java.util.ArrayList<>(own.stream()
                .map(order -> toResponse(order, orderItemRepository.findByOrderId(order.getId()), splitIds.contains(order.getId())))
                .toList());
        java.util.Set<UUID> sharedIds = shareRepository.findByParticipantIdAndStatusIn(actorUserId, SplitService.visibleStatuses()).stream()
                .map(com.waylo.packagebookingservice.domain.OrderSplitShare::getOrderId).collect(java.util.stream.Collectors.toSet());
        List<Order> shared = sharedIds.isEmpty() ? List.of() : orderRepository.findAllById(sharedIds).stream()
                .filter(o -> !o.getCustomerId().equals(actorUserId)).toList();
        if (shared.isEmpty()) return out;
        java.util.Map<UUID, String> names = ownerNames(shared.stream().map(Order::getCustomerId).collect(java.util.stream.Collectors.toSet()));
        for (Order o : shared) out.add(toResponse(o, orderItemRepository.findByOrderId(o.getId()), true).asShared(names.get(o.getCustomerId())));
        out.sort(java.util.Comparator.comparing(OrderResponse::createdAt, java.util.Comparator.nullsLast(java.util.Comparator.reverseOrder())));
        return out;
    }

    private static PaymentEscrowClient.PolicyDto policyOf(OrderItem item) {
        return new PaymentEscrowClient.PolicyDto(item.getCancellationPolicy(), item.getCancelFreeHoursBefore(),
                CancellationPolicyResolver.serviceStart(item));
    }

    @Override
    @Transactional(readOnly = true)
    public com.waylo.packagebookingservice.dto.CancellationPreviewResponse cancellationPreview(UUID actorUserId, UUID orderId) {
        requireIdentity(actorUserId);
        Order order = findOrThrow(orderId);
        requireOwner(actorUserId, order);
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        String blocked = null;
        List<com.waylo.packagebookingservice.dto.CancellationPreviewResponse.Item> out = new java.util.ArrayList<>();
        BigDecimal total = BigDecimal.ZERO.setScale(2);
        List<PaymentEscrowClient.CancellationDto> refunds = new java.util.ArrayList<>();
        if (order.getStatus() == OrderStatus.CANCELLED || order.getStatus() == OrderStatus.FAILED || order.getStatus() == OrderStatus.EXPIRED) {
            blocked = order.getStatus() == OrderStatus.CANCELLED ? "ALREADY_CANCELLED" : "TERMINAL_STATE";
        }
        if (blocked == null && CarPickupGuard.anyPickedUp(items)) blocked = CarPickupGuard.CODE; // DECISIONS-3112 1.2
        for (OrderItem item : items) {
            BigDecimal charged = item.getNetAmount() != null ? item.getNetAmount() : item.getSubtotal();
            String outcome = "UNPAID";
            BigDecimal refund = BigDecimal.ZERO.setScale(2);
            if (blocked != null) {
                outcome = item.getCancelOutcome() == null ? "NONE" : item.getCancelOutcome();
                refund = item.getRefundAmount() == null ? refund : item.getRefundAmount();
            } else if (order.getStatus() == OrderStatus.CONFIRMED) {
                var p = paymentEscrowClient.preview(item.getId(), policyOf(item)).data();
                if (!p.cancellable()) {
                    blocked = "DEPARTED".equals(p.blockedReason()) ? "DEPARTED" : "ALREADY_USED"; // DEPARTED: bus left (BUS-COMPLIANCE 5.3)
                    outcome = "NONE";
                } else {
                    outcome = p.outcome();
                    refund = p.refundAmount();
                    refunds.add(p);
                }
            }
            total = total.add(refund);
            out.add(new com.waylo.packagebookingservice.dto.CancellationPreviewResponse.Item(item.getId(), item.getDescription(),
                    item.getCancellationPolicy(), item.getCancelFreeHoursBefore(), outcome, charged, refund));
        }
        if (blocked != null && order.getStatus() == OrderStatus.CONFIRMED) {
            total = BigDecimal.ZERO.setScale(2);
            refunds.clear();
        }
        return new com.waylo.packagebookingservice.dto.CancellationPreviewResponse(orderId, blocked == null, blocked,
                order.getCurrency(), total, out, payerRefunds(order, refunds));
    }

    /**
     * PERSONA-FIXES-CONTRACT.md 12.11: the payers' parts of these escrow answers (payment-service, stored allocation rows) added
     * up per payer, the owner first, with crm display names. Empty for a single payer order.
     */
    private List<com.waylo.packagebookingservice.dto.PayerRefund> payerRefunds(Order order,
                                                                              List<PaymentEscrowClient.CancellationDto> results) {
        java.util.LinkedHashMap<UUID, BigDecimal> sum = new java.util.LinkedHashMap<>();
        for (var r : results) {
            if (r == null || r.payerRefunds() == null || !"REFUND".equals(r.outcome())) continue;
            for (var p : r.payerRefunds()) {
                if (p != null && p.userId() != null && p.amount() != null && p.amount().signum() > 0) sum.merge(p.userId(), p.amount(), BigDecimal::add);
            }
        }
        if (sum.isEmpty()) return List.of();
        java.util.Map<UUID, String> names = ownerNames(sum.keySet());
        return sum.entrySet().stream()
                .sorted(java.util.Comparator.comparing(e -> !e.getKey().equals(order.getCustomerId())))
                .map(e -> new com.waylo.packagebookingservice.dto.PayerRefund(e.getKey(), names.get(e.getKey()),
                        e.getValue().setScale(2, java.math.RoundingMode.HALF_EVEN)))
                .toList();
    }

    @Override
    public OrderResponse cancel(UUID actorUserId, UUID orderId, Long expectedVersion) {
        requireIdentity(actorUserId);
        Order order = findOrThrow(orderId);
        requireOwner(actorUserId, order);

        if (order.getStatus() == OrderStatus.CANCELLED) {
            throw new BusinessRuleException("ALREADY_CANCELLED", "Order is already cancelled");
        }
        if (order.getStatus() == OrderStatus.FAILED) {
            throw new BusinessRuleException("TERMINAL_STATE", "Order is in a terminal failed state");
        }
        if (order.getStatus() == OrderStatus.EXPIRED) {
            throw new BusinessRuleException("TERMINAL_STATE", "Order expired before payment");
        }
        if (splitOpen(orderId)) {
            throw new BusinessRuleException("SPLIT_OPEN", "Order is being split, cancel it with POST /api/orders/{id}/split/cancel");
        }

        if (expectedVersion != null && !expectedVersion.equals(order.getVersion())) {
            throw new org.springframework.orm.ObjectOptimisticLockingFailureException(Order.class, order.getId().toString());
        }
        requireNoCompletedCheckin(order);
        CarPickupGuard.lockAndRequireNotPickedUp(orderItemRepository, orderItemRepository.findByOrderId(orderId)); // DECISIONS-3112 1.2

        // Paid order (CONFIRMED): decide every item from its stored policy snapshot. Check first that no item has left escrow
        // (redeemed or no-show) so a rejected cancel never leaves some items already settled. If payment-service is down
        // this throws 503 and the order stays unchanged.
        boolean allRefunded = true;
        BigDecimal openTicketAmount = BigDecimal.ZERO;
        List<PaymentEscrowClient.CancellationDto> refunds = new java.util.ArrayList<>();
        boolean wasPaid = order.getStatus() == OrderStatus.CONFIRMED;
        java.util.Set<UUID> alreadySettled = new java.util.HashSet<>(); // refunded at confirm, hold already released
        if (order.getStatus() == OrderStatus.CONFIRMED) {
            orderItemRepository.findByOrderId(order.getId()).stream().filter(i -> i.getCancelOutcome() != null)
                    .forEach(i -> alreadySettled.add(i.getId()));
            List<OrderItem> items = orderItemRepository.findByOrderId(order.getId());
            for (OrderItem item : items) {
                var preview = paymentEscrowClient.preview(item.getId(), policyOf(item)).data();
                if (preview != null && !preview.cancellable()) {
                    if ("DEPARTED".equals(preview.blockedReason())) {
                        throw new BusinessRuleException("BUS_DEPARTED", "The bus has departed, the ticket cannot be cancelled");
                    }
                    throw new BusinessRuleException("ESCROW_ALREADY_RELEASED",
                            "An item of this order was already used or settled, the order cannot be cancelled");
                }
            }
            for (OrderItem item : items) {
                var r = cancelEscrowItem(order, item);
                refunds.add(r);
                allRefunded &= "REFUND".equals(r.outcome());
                if ("OPEN_TICKET".equals(r.outcome())) openTicketAmount = openTicketAmount.add(r.chargedAmount());
            }
            // BUS-COMPLIANCE section 5.2: one "Açık bilet" coupon per purchase worth what was paid for the cancelled tickets
            if (openTicketAmount.signum() > 0) {
                issueOpenTicketCoupon(order, orderItemRepository.findByOrderId(order.getId()).stream()
                        .filter(i -> "OPEN_TICKET".equals(i.getCancelOutcome())).toList(), openTicketAmount);
            }
        }

        // Release hotel holds: if hotel-service is down this throws 503 and the order stays unchanged.
        for (OrderItem item : orderItemRepository.findByOrderId(order.getId())) {
            if (alreadySettled.contains(item.getId())) continue;
            releaseInventory(item);
        }

        order.setStatus(OrderStatus.CANCELLED);
        order = orderRepository.saveAndFlush(order);
        if (allRefunded) pricingApplier.release(order.getId()); // promo is consumed when nothing was refunded
        voucherService.voidForOrder(order.getId());

        List<OrderItem> cancelledItems = orderItemRepository.findByOrderId(order.getId());
        OrderCancelledEvent cancelled = new OrderCancelledEvent(order.getId(), order.getCustomerId(), wasPaid, order.getCurrency(),
                cancelledItems.stream()
                        .map(i -> i.getRefundAmount() == null || !"REFUND".equals(i.getCancelOutcome()) ? BigDecimal.ZERO : i.getRefundAmount())
                        .reduce(BigDecimal.ZERO, BigDecimal::add),
                cancelledItems.stream().map(OrderServiceImpl::eventItem).toList());
        if (openTicketAmount.signum() > 0) {
            cancelled.setOpenTicketAmount(openTicketAmount);
            cancelledItems.stream().map(OrderItem::getOpenTicketCode).filter(java.util.Objects::nonNull).findFirst()
                    .ifPresent(cancelled::setOpenTicketCode);
        }
        cancelled.setPayerRefunds(payerRefunds(order, refunds));
        eventPublisher.publishOrderCancelled(cancelled);

        return toResponse(order, orderItemRepository.findByOrderId(order.getId()));
    }

    // ---- ITEM-CANCEL-CONTRACT.md (D105): customer cancels one HOTEL, CAR or BUS item of a confirmed order ----

    static final String ITEM_NOT_AVAILABLE_TEXT = "Bu kalem \u00e7evrim i\u00e7i iptal edilemiyor. Destek talebi a\u00e7abilirsiniz.";
    static final String OPEN_TICKET_TEXT = "Tutar a\u00e7\u0131k bilet kuponu olarak verilir.";
    static final String REFUND_TO_CARD = "card";

    private record ItemCtx(Order order, OrderItem item) {}

    private ItemCtx cancellableItemOf(UUID actorUserId, UUID orderId, UUID itemId) {
        requireIdentity(actorUserId);
        Order order = findOrThrow(orderId);
        requireOwner(actorUserId, order);
        OrderItem item = orderItemRepository.findById(itemId).filter(i -> orderId.equals(i.getOrderId()))
                .orElseThrow(() -> new ResourceNotFoundException("OrderItem", "id", itemId));
        if (item.getVertical() != OrderItemVertical.HOTEL && item.getVertical() != OrderItemVertical.CAR
                && item.getVertical() != OrderItemVertical.BUS && item.getVertical() != OrderItemVertical.TOUR) {
            throw new com.waylo.packagebookingservice.exception.SplitException(409, "CANCEL_NOT_AVAILABLE", ITEM_NOT_AVAILABLE_TEXT);
        }
        if (item.getCancelOutcome() != null || order.getStatus() == OrderStatus.CANCELLED) {
            throw new com.waylo.packagebookingservice.exception.SplitException(409, "ALREADY_CANCELLED", "Bu kalem zaten iptal edildi.");
        }
        if (order.getStatus() != OrderStatus.CONFIRMED) {
            throw new com.waylo.packagebookingservice.exception.SplitException(409, "CANCEL_NOT_AVAILABLE", ITEM_NOT_AVAILABLE_TEXT);
        }
        if (splitOpen(orderId)) {
            throw new BusinessRuleException("SPLIT_OPEN", "Order is being split, cancel it with POST /api/orders/{id}/split/cancel");
        }
        CarPickupGuard.requireNotPickedUp(List.of(item)); // DECISIONS-3112 1.2 (quote and cancel)
        return new ItemCtx(order, item);
    }

    private void requireEscrowCancellable(PaymentEscrowClient.CancellationDto preview) {
        if (preview == null || preview.cancellable()) return;
        if ("DEPARTED".equals(preview.blockedReason())) {
            throw new BusinessRuleException("BUS_DEPARTED", "The bus has departed, the ticket cannot be cancelled");
        }
        throw new BusinessRuleException("ESCROW_ALREADY_RELEASED",
                "An item of this order was already used or settled, the order cannot be cancelled");
    }

    private static com.waylo.packagebookingservice.dto.CancelQuoteResponse itemQuote(String outcome, BigDecimal refund) {
        boolean open = "OPEN_TICKET".equals(outcome);
        BigDecimal refundTry = "REFUND".equals(outcome) && refund != null ? refund : BigDecimal.ZERO.setScale(2);
        return new com.waylo.packagebookingservice.dto.CancelQuoteResponse(null, refundTry, REFUND_TO_CARD, null, null, null,
                open ? OPEN_TICKET_TEXT : null);
    }

    @Override
    @Transactional(readOnly = true)
    public com.waylo.packagebookingservice.dto.CancelQuoteResponse itemCancelQuote(UUID actorUserId, UUID orderId, UUID itemId) {
        ItemCtx c = cancellableItemOf(actorUserId, orderId, itemId);
        var preview = paymentEscrowClient.preview(c.item().getId(), policyOf(c.item())).data();
        requireEscrowCancellable(preview);
        var quote = itemQuote(preview == null ? null : preview.outcome(), preview == null ? null : preview.refundAmount());
        return withPayers(quote, payerRefunds(c.order(), preview == null ? List.of() : List.of(preview)));
    }

    private static com.waylo.packagebookingservice.dto.CancelQuoteResponse withPayers(
            com.waylo.packagebookingservice.dto.CancelQuoteResponse q, List<com.waylo.packagebookingservice.dto.PayerRefund> payers) {
        return new com.waylo.packagebookingservice.dto.CancelQuoteResponse(q.quoteId(), q.refundTry(), q.refundTo(), q.expiresAt(),
                q.supplierRefund(), q.supplierCurrency(), q.message(), payers);
    }

    /**
     * Cancels one HOTEL, CAR or BUS item at once: escrow cancel per its policy, inventory back, voucher void. The order stays
     * CONFIRMED while another item is active and ends CANCELLED when none is left. A second call is 409 ALREADY_CANCELLED.
     */
    @Override
    public com.waylo.packagebookingservice.dto.CancelQuoteResponse itemCancel(UUID actorUserId, UUID orderId, UUID itemId) {
        // DECISIONS-3112 2.3: same locks, same order as the licence deadline cancel and the pickup scan (voucher, then item)
        orderItemRepository.lockVoucherOfItem(itemId);
        orderItemRepository.lockItem(itemId);
        ItemCtx c = cancellableItemOf(actorUserId, orderId, itemId);
        Order order = c.order();
        OrderItem item = c.item();
        requireEscrowCancellable(paymentEscrowClient.preview(item.getId(), policyOf(item)).data());
        var r = cancelEscrowItem(order, item);
        if ("OPEN_TICKET".equals(r.outcome()) && r.chargedAmount().signum() > 0) {
            issueOpenTicketCoupon(order, List.of(item), r.chargedAmount());
        }
        releaseInventory(item);
        voucherService.voidForItem(item.getId());

        List<OrderItem> all = orderItemRepository.findByOrderId(orderId);
        boolean noneLeft = all.stream().allMatch(i -> i.getCancelOutcome() != null);
        if (noneLeft) {
            order.setStatus(OrderStatus.CANCELLED);
            order = orderRepository.saveAndFlush(order);
            if (all.stream().allMatch(i -> "REFUND".equals(i.getCancelOutcome()))) pricingApplier.release(orderId);
        }
        BigDecimal refund = "REFUND".equals(r.outcome()) && r.refundAmount() != null ? r.refundAmount() : BigDecimal.ZERO.setScale(2);
        OrderCancelledEvent event = new OrderCancelledEvent(order.getId(), order.getCustomerId(), true, order.getCurrency(), refund,
                List.of(eventItem(item)));
        if ("OPEN_TICKET".equals(r.outcome())) {
            event.setOpenTicketAmount(r.chargedAmount());
            if (item.getOpenTicketCode() != null) event.setOpenTicketCode(item.getOpenTicketCode());
        }
        event.setItemCancel(!noneLeft); // the order stays active: the customer mail names the item, not the order
        List<com.waylo.packagebookingservice.dto.PayerRefund> payers = payerRefunds(order, List.of(r));
        event.setPayerRefunds(payers);
        eventPublisher.publishOrderCancelled(event);
        return withPayers(itemQuote(r.outcome(), refund), payers);
    }

    /** Escrow cancel of one item per its policy snapshot; records the outcome on the item (shared by order and item cancel). */
    private PaymentEscrowClient.CancellationDto cancelEscrowItem(Order order, OrderItem item) {
        var r = paymentEscrowClient.cancel(item.getId(), policyOf(item)).data();
        item.setCancelOutcome(r.outcome());
        item.setRefundAmount(r.refundAmount());
        CancelFacts.mark(item, CancelFacts.CUSTOMER, null); // D139
        orderItemRepository.save(item);
        if ("REFUND".equals(r.outcome())) pricingApplier.returnLoyalty(order.getId(), item, r.refundAmount()); // LOYALTY 4.1
        return r;
    }

    /** BUS-COMPLIANCE-CONTRACT.md section 5.2: one "A\u00e7\u0131k bilet" coupon worth what was paid for the given cancelled tickets. */
    private void issueOpenTicketCoupon(Order order, List<OrderItem> tickets, BigDecimal amount) {
        String code = pricingApplier.issueOpenTicket(order.getId(), order.getCustomerId(), amount, order.getCurrency());
        for (OrderItem t : tickets) {
            t.setOpenTicketCode(code);
            orderItemRepository.save(t);
        }
    }

    /** Gives the item's inventory back per vertical (hotel hold already gone is not an error). */
    private void releaseInventory(OrderItem item) {
        if (item.getFulfillmentRef() == null) return;
        if (item.getVertical() == OrderItemVertical.HOTEL) {
            try {
                hotelHoldClient.release(item.getFulfillmentRef());
            } catch (HotelRejectedException alreadyGone) {
                log.info("Hold {} not releasable ({}), continuing cancel", item.getFulfillmentRef(), alreadyGone.getCode());
            }
        } else if (item.getVertical() == OrderItemVertical.CAR) {
            carHoldClient.release(item.getFulfillmentRef());
        } else if (item.getVertical() == OrderItemVertical.BUS) {
            busHoldClient.release(item.getFulfillmentRef());
        } else if (item.getVertical() == OrderItemVertical.FLIGHT) {
            flightHoldClient.release(item.getFulfillmentRef());
        } else if (item.getVertical() == OrderItemVertical.TOUR) {
            tours().release(item.getFulfillmentRef());
        }
    }

    /**
     * BUS-COMPLIANCE-CONTRACT.md section 5.4: the bus company cancelled a trip with sold tickets. Every BUS item held by one
     * of the given bus holds gets a full money refund (whatever the 12 h rule says); the order is cancelled when nothing
     * else is left in it. The customer is told with the carrier's text. Idempotent: refunded items are skipped.
     */
    @Override
    public void carrierCancelBus(UUID orderId, java.util.Collection<UUID> busHoldIds, String message) {
        sellerCancel(orderId, OrderItemVertical.BUS, busHoldIds, message);
    }

    /**
     * DECISIONS-3112-CONTRACT 8.4: the agency cancelled a departure (or it did not reach its minimum). The same seller
     * cancellation path as a cancelled bus trip: every TOUR item of these holds is refunded in full to its payers
     * (split shares, promo and points included), the places are given back. Idempotent.
     */
    @Override
    public void agencyCancelTour(UUID orderId, java.util.Collection<UUID> tourHoldIds, String message) {
        // same locks, same order as the departure-day scan and a customer item cancel (voucher, then item)
        for (UUID holdId : tourHoldIds) {
            for (String itemId : orderItemRepository.findTourItemIdsByFulfillmentRef(holdId)) {
                UUID id = UUID.fromString(itemId);
                orderItemRepository.lockVoucherOfItem(id);
                orderItemRepository.lockItem(id);
            }
        }
        sellerCancel(orderId, OrderItemVertical.TOUR, tourHoldIds, message);
        for (OrderItem i : orderItemRepository.findByOrderId(orderId)) {
            if (i.getVertical() == OrderItemVertical.TOUR && tourHoldIds.contains(i.getFulfillmentRef())
                    && "REFUND".equals(i.getCancelOutcome())) {
                voucherService.voidForItem(i.getId());
            }
        }
    }

    /** Items a seller cancellation of {@code path} may refund: TOUR for an agency, BUS and CAR on the bus path. */
    private static boolean sellerVertical(OrderItemVertical path, OrderItemVertical item) {
        return path == OrderItemVertical.TOUR ? item == OrderItemVertical.TOUR
                : item == OrderItemVertical.BUS || item == OrderItemVertical.CAR;
    }

    /** A seller (bus company, travel agency) cancelled the service: full refund of the given holds' items. */
    private void sellerCancel(UUID orderId, OrderItemVertical vertical, java.util.Collection<UUID> busHoldIds, String message) {
        Order order = findOrThrow(orderId);
        if (order.getStatus() != OrderStatus.CONFIRMED) return; // unpaid holds are released by the seller's side itself
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        BigDecimal refunded = BigDecimal.ZERO;
        boolean changed = false;
        List<PaymentEscrowClient.CancellationDto> refunds = new java.util.ArrayList<>();
        for (OrderItem item : items) {
            if (!sellerVertical(vertical, item.getVertical()) // CAR rides the BUS path: DECISIONS-3112 2.3
                    || !busHoldIds.contains(item.getFulfillmentRef())
                    || item.getCancelOutcome() != null) continue;
            var policy = new PaymentEscrowClient.PolicyDto("FREE_CANCELLATION", null, CancellationPolicyResolver.serviceStart(item));
            var preview = paymentEscrowClient.preview(item.getId(), policy).data();
            if (preview != null && !preview.cancellable()) continue; // boarded (scanned) or already settled: nothing to refund
            var r = paymentEscrowClient.cancel(item.getId(), policy).data();
            refunds.add(r);
            item.setCancelOutcome(r.outcome());
            item.setRefundAmount(r.refundAmount());
            CancelFacts.mark(item, item.getVertical() == OrderItemVertical.CAR ? CancelFacts.WAYLO : CancelFacts.SELLER, message); // D139
            orderItemRepository.save(item);
            if (item.getVertical() == OrderItemVertical.CAR) voucherService.voidForItem(item.getId());
            if ("REFUND".equals(r.outcome())) pricingApplier.returnLoyalty(orderId, item, r.refundAmount()); // LOYALTY 4.1
            if ("REFUND".equals(r.outcome()) && r.refundAmount() != null) refunded = refunded.add(r.refundAmount());
            changed = true;
        }
        if (!changed) return;
        List<OrderItem> after = orderItemRepository.findByOrderId(orderId);
        if (after.stream().allMatch(i -> i.getCancelOutcome() != null)) {
            order.setStatus(OrderStatus.CANCELLED);
            order = orderRepository.saveAndFlush(order);
            voucherService.voidForOrder(order.getId());
        }
        OrderCancelledEvent e = new OrderCancelledEvent(order.getId(), order.getCustomerId(), true, order.getCurrency(), refunded,
                after.stream().filter(i -> sellerVertical(vertical, i.getVertical()) && busHoldIds.contains(i.getFulfillmentRef()))
                        .map(OrderServiceImpl::eventItem).toList());
        e.setCancelReason(message);
        e.setPayerRefunds(payerRefunds(order, refunds));
        e.setCancelledBy(vertical == OrderItemVertical.BUS && after.stream().filter(i -> busHoldIds.contains(i.getFulfillmentRef()))
                .allMatch(i -> i.getVertical() == OrderItemVertical.CAR) ? CancelFacts.WAYLO : CancelFacts.SELLER); // D139
        e.setOrderActive(order.getStatus() == OrderStatus.CONFIRMED);
        eventPublisher.publishOrderCancelled(e);
    }

    @Override
    public List<CarrierFee> carrierCancelFlight(UUID orderId, String flightNumber, String message) {
        Order order = findOrThrow(orderId);
        if (order.getStatus() != OrderStatus.CONFIRMED && order.getStatus() != OrderStatus.CANCELLED) return List.of(); // unpaid: hold expires
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        BigDecimal refunded = BigDecimal.ZERO;
        List<OrderItem> hit = new java.util.ArrayList<>();
        for (OrderItem item : items) {
            if (item.getVertical() != OrderItemVertical.FLIGHT || item.getCancelOutcome() != null) continue;
            if (flightNumber != null && !flightNumber.equalsIgnoreCase(item.getFlightNumber())) continue;
            var policy = new PaymentEscrowClient.PolicyDto("FREE_CANCELLATION", null, CancellationPolicyResolver.serviceStart(item));
            var r = paymentEscrowClient.cancel(item.getId(), policy).data();
            item.setCancelOutcome(r.outcome());
            item.setRefundAmount(r.refundAmount());
            item.setCarrierCancelled(true);
            CancelFacts.mark(item, CancelFacts.SELLER, message); // D139
            orderItemRepository.save(item);
            if ("REFUND".equals(r.outcome())) pricingApplier.returnLoyalty(orderId, item, r.refundAmount()); // LOYALTY 4.1
            if ("REFUND".equals(r.outcome()) && r.refundAmount() != null) refunded = refunded.add(r.refundAmount());
            hit.add(item);
        }
        if (!hit.isEmpty()) {
            List<OrderItem> after = orderItemRepository.findByOrderId(orderId);
            if (order.getStatus() == OrderStatus.CONFIRMED && after.stream().allMatch(i -> i.getCancelOutcome() != null)) {
                order.setStatus(OrderStatus.CANCELLED);
                order = orderRepository.saveAndFlush(order);
                voucherService.voidForOrder(order.getId());
            }
            BigDecimal fees = hit.stream().map(OrderItem::getServiceFeeAmount).filter(java.util.Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            OrderCancelledEvent e = new OrderCancelledEvent(order.getId(), order.getCustomerId(), true, order.getCurrency(),
                    refunded.add(fees), hit.stream().map(OrderServiceImpl::eventItem).toList());
            e.setCancelReason(message);
            e.setCancelledBy(CancelFacts.SELLER); // D139
            e.setOrderActive(order.getStatus() == OrderStatus.CONFIRMED);
            eventPublisher.publishOrderCancelled(e);
        }
        return items.stream().filter(OrderItem::isCarrierCancelled)
                .filter(i -> i.getServiceFeeAmount() != null && i.getServiceFeeAmount().signum() > 0)
                .map(i -> new CarrierFee(i.getId(), i.getServiceFeeAmount())).toList();
    }

    /** D67-D71: a paid order with a flight whose online check-in is complete cannot be cancelled. checkin-service down: 503, nothing changes. */
    private void requireNoCompletedCheckin(Order order) {
        if (order.getStatus() != OrderStatus.CONFIRMED) return;
        boolean hasFlight = orderItemRepository.findByOrderId(order.getId()).stream().anyMatch(i -> i.getVertical() == OrderItemVertical.FLIGHT);
        if (!hasFlight) return;
        boolean checkedIn;
        try {
            var r = checkinClient.orderCheckedIn(order.getId());
            checkedIn = r != null && r.checkedIn();
        } catch (RuntimeException e) {
            log.error("checkin-service lookup failed for order {}: {}", order.getId(), e.getMessage());
            throw new com.waylo.packagebookingservice.exception.CheckinStateException("CHECKIN_SERVICE_UNAVAILABLE",
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Check-in durumu şu an alınamadı, lütfen biraz sonra tekrar deneyin.");
        }
        if (checkedIn) {
            throw new com.waylo.packagebookingservice.exception.CheckinStateException("CHECKED_IN_NOT_CANCELLABLE",
                    org.springframework.http.HttpStatus.CONFLICT, "Check-in yapılmış bir uçuş içeren sipariş iptal edilemez.");
        }
    }

    @Override
    @Transactional(readOnly = true)
    public InternalOrderResponse getInternal(UUID orderId) {
        Order order = findOrThrow(orderId);
        InternalOrderResponse r = toInternal(order, orderItemRepository.findByOrderId(orderId));
        return new InternalOrderResponse(r.id(), r.customerId(), r.status(), r.currency(), r.totalAmount(), r.items(),
                r.refundItemIds(), splitOpen(orderId));
    }

    @Override
    @Transactional(readOnly = true)
    public List<com.waylo.packagebookingservice.dto.FlightAffectedItem> findAffectedFlightItems(String flightNumber, java.time.LocalDate departureDate) {
        java.time.Instant from = departureDate == null ? java.time.Instant.EPOCH
                : departureDate.atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
        java.time.Instant to = departureDate == null ? java.time.Instant.parse("9999-01-01T00:00:00Z")
                : departureDate.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
        return orderItemRepository.findConfirmedFlightItems(flightNumber, from, to);
    }

    @Override
    public InternalOrderResponse markPaid(UUID orderId) {
        Order order = findOrThrow(orderId);
        List<OrderItem> items = orderItemRepository.findByOrderId(orderId);
        if (order.getStatus() == OrderStatus.CONFIRMED) {
            pricingApplier.commitLoyalty(orderId); // LOYALTY 3.4, idempotent: finishes a commit that failed on the first call
            voucherService.createForItems(items.stream().filter(i -> !"REFUND".equals(i.getCancelOutcome())).toList()); // idempotent
            return toInternal(order, items);
        }
        if (order.getStatus() == OrderStatus.EXPIRED) {
            throw new com.waylo.packagebookingservice.exception.OrderExpiredException("Order expired before payment, the payment must be cancelled or refunded");
        }
        if (order.getStatus() != OrderStatus.PENDING) {
            throw new BusinessRuleException("ORDER_NOT_PAYABLE", "Order is " + order.getStatus() + ", it cannot be marked paid");
        }
        if (splitOpen(orderId)) {
            throw new BusinessRuleException("ORDER_SPLIT", "Order is split, every share is paid separately");
        }
        // Hold confirm is idempotent. Single item: a rejection propagates (422) and payment-service cancels the provider
        // payment and rolls back. Package (N > 1): a failed item is refunded alone and the rest is kept
        // (PACKAGE-ORDER-CONTRACT.md section 4); if every item fails the first error propagates and all is rolled back.
        List<OrderItem> confirmed = new java.util.ArrayList<>();
        RuntimeException firstFailure = null;
        for (OrderItem item : items) {
            try {
                confirmHold(item);
                confirmed.add(item);
            } catch (RuntimeException e) {
                if (items.size() == 1) throw e;
                log.error("Confirm of {} hold {} failed after payment, item will be refunded", item.getVertical(), item.getFulfillmentRef(), e);
                if (firstFailure == null) firstFailure = e;
                item.setCancelOutcome("REFUND");
                item.setRefundAmount(item.getNetAmount() != null ? item.getNetAmount() : item.getSubtotal());
                // a failed ticket is Waylo's failure: the flight service fee goes back too (D81); payment refunds it per item
                if (item.getVertical() == OrderItemVertical.FLIGHT) item.setCarrierCancelled(true);
                CancelFacts.mark(item, CancelFacts.WAYLO, null); // D139
                orderItemRepository.save(item);
                releaseHoldQuietly(item.getVertical(), item.getFulfillmentRef());
            }
        }
        if (confirmed.isEmpty() && firstFailure != null) throw firstFailure;
        order.setStatus(OrderStatus.CONFIRMED);
        if (order.getPaidAt() == null) order.setPaidAt(java.time.Instant.now()); // D116 booking document "Ödeme tarihi", set once
        order = orderRepository.saveAndFlush(order);
        // LOYALTY 3.4: captured payment spends the held points; an item refunded right away gives its share back (4.1)
        pricingApplier.commitLoyalty(orderId);
        for (OrderItem item : items) {
            if ("REFUND".equals(item.getCancelOutcome())) pricingApplier.returnLoyalty(orderId, item, item.getRefundAmount());
        }
        voucherService.createForItems(confirmed);
        eventPublisher.publishOrderPaid(paidEvent(order, confirmed));
        return toInternal(order, items);
    }

    @Override
    public boolean expireIfStale(UUID orderId, java.time.Instant cutoff) {
        Order order = orderRepository.findByIdForUpdateSkipLocked(orderId).orElse(null);
        if (order == null || order.getStatus() != OrderStatus.PENDING
                || order.getHoldExpiresAt() == null || !order.getHoldExpiresAt().isBefore(cutoff)
                || splitOpen(orderId)) { // an open split is ended by SplitExpiryJob, which also refunds paid shares
            return false;
        }
        for (OrderItem item : orderItemRepository.findByOrderId(orderId)) {
            if (item.getFulfillmentRef() != null && item.getCancelOutcome() == null) {
                releaseHoldQuietly(item.getVertical(), item.getFulfillmentRef());
            }
        }
        pricingApplier.release(orderId);
        order.setStatus(OrderStatus.EXPIRED);
        orderRepository.saveAndFlush(order);
        eventPublisher.publishOrderExpired(new OrderExpiredEvent(order.getId(), order.getCustomerId(), order.getCurrency(), order.getTotalAmount()));
        log.info("Order {} expired: holds ran out unpaid", orderId);
        return true;
    }

    @Override
    public void cancelForSplit(UUID orderId) {
        Order order = findOrThrow(orderId);
        if (order.getStatus() != OrderStatus.PENDING) return;
        for (OrderItem item : orderItemRepository.findByOrderId(orderId)) {
            if (item.getFulfillmentRef() != null && item.getCancelOutcome() == null) {
                releaseHoldQuietly(item.getVertical(), item.getFulfillmentRef());
            }
        }
        pricingApplier.release(orderId);
        order.setStatus(OrderStatus.CANCELLED);
        orderRepository.saveAndFlush(order);
    }

    /** Customer facing summary of the confirmed items. No voucher code or QR payload is ever put on the bus.
     *  Package-visible for AccountingSendService (COMPANY-CUSTOMERS-CONTRACT 3.4). */
    OrderPaidEvent paidEvent(Order order, List<OrderItem> confirmed) {
        List<OrderPaidEvent.Item> list = confirmed.stream().map(OrderServiceImpl::eventItem).toList();
        if (specialRequestService != null) list = specialRequestService.decorate(confirmed, list);
        return new OrderPaidEvent(order.getId(), order.getCustomerId(), order.getCurrency(), paidTotal(confirmed), list);
    }

    /** What the customer actually paid for the confirmed items: subtotals plus the platform service fee (flights). */
    static BigDecimal paidTotal(List<OrderItem> confirmed) {
        return confirmed.stream()
                .map(i -> i.getServiceFeeAmount() == null ? i.getSubtotal() : i.getSubtotal().add(i.getServiceFeeAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    static OrderPaidEvent.Item eventItem(OrderItem i) {
        {
            String start = null, end = null;
            switch (i.getVertical()) {
                case HOTEL -> { start = String.valueOf(i.getCheckIn()); end = String.valueOf(i.getCheckOut()); }
                case CAR, BUS, TOUR -> { start = i.getPickupAt() == null ? null : i.getPickupAt().toString();
                                   end = i.getReturnAt() == null ? null : i.getReturnAt().toString(); }
                // i6 (hog 01.01): the departure hour at the airport ("2027-02-06T00:55:00"), else the instant as before
                case FLIGHT -> start = localDeparture(i) != null ? localDeparture(i) : i.getDepartureAt() == null ? null : i.getDepartureAt().toString();
            }
            if ("null".equals(start)) start = null;
            if ("null".equals(end)) end = null;
            BigDecimal refund = i.getRefundAmount() == null || !"REFUND".equals(i.getCancelOutcome()) ? null : i.getRefundAmount();
            boolean duffel = i.getVertical() == OrderItemVertical.FLIGHT && DUFFEL.equals(i.getSupplier());
            boolean pending = TICKETING_PENDING.equals(i.getTicketingStatus());
            java.util.List<String> tickets = duffel && !pending ? ticketNumbers(i.getTicketNumber()) : null;
            return new OrderPaidEvent.Item(i.getVertical().name(), i.getDescription(), start, end, i.getSubtotal(),
                    i.getSupplierOrganizationId(), refund, paidTaxLines(i.getTaxLinesJson()),
                    i.getVertical() == OrderItemVertical.FLIGHT ? i.getAirlineName() : null, i.getServiceFeeAmount(),
                    pending ? Boolean.TRUE : null,
                    pending ? null : bookingCode(i),
                    tickets == null || tickets.isEmpty() ? null : tickets,
                    duffel ? Boolean.valueOf(i.isTestMode()) : null, // FALSE = live DUFFEL (some airlines issue no e-ticket numbers)
                    duffel && !pending ? seatCustomerRefund(i) : null,
                    mailPassengers(i), cancelRuleText(i, java.time.Instant.now()),
                    i.getVertical() == OrderItemVertical.TOUR ? i.getTourMeetingPoint() : null)
                    .withHotel(i.getVertical() == OrderItemVertical.HOTEL ? i.getHotelId() : null);
        }
    }

    /**
     * PERSONA-FIXES 6.4: the booking code the order page shows. A flight's PNR (DUFFEL or INTERNAL), a BUS item's code as the
     * e-ticket prints it (bus-service ETicketService.pnr: first 8 hex digits of the booking id = the hold id); else null.
     */
    static String bookingCode(OrderItem i) {
        if (i.getVertical() == OrderItemVertical.FLIGHT) return i.getPnr() == null || i.getPnr().isBlank() ? null : i.getPnr().trim();
        if (i.getVertical() == OrderItemVertical.BUS && i.getFulfillmentRef() != null) {
            return i.getFulfillmentRef().toString().replace("-", "").substring(0, 8).toUpperCase(java.util.Locale.ROOT);
        }
        return null;
    }

    /** PERSONA-FIXES 6.4: names and seats only (KVKK, never identity number, gender or phone); null when the item has none. */
    static java.util.List<OrderPaidEvent.Passenger> mailPassengers(OrderItem i) {
        java.util.List<OrderPaidEvent.Passenger> out = new java.util.ArrayList<>();
        String json = i.getVertical() == OrderItemVertical.BUS ? i.getBusPassengersJson()
                : i.getVertical() == OrderItemVertical.TOUR ? i.getTourPassengersJson()
                : i.getVertical() == OrderItemVertical.FLIGHT ? i.getDuffelPassengersJson() : null;
        if (json != null && !json.isBlank()) {
            try {
                for (tools.jackson.databind.JsonNode p : PASSENGERS_MAPPER.readTree(json)) {
                    String name = p.has("name") ? p.path("name").asString("")
                            : (p.path("firstName").asString("") + " " + p.path("lastName").asString(""));
                    String seat = p.path("seat").isMissingNode() || p.path("seat").isNull() ? null : p.path("seat").asString();
                    if (seat == null && p.path("seats").isArray() && !p.path("seats").isEmpty()) {
                        java.util.List<String> seats = new java.util.ArrayList<>();
                        p.path("seats").forEach(s -> seats.add(s.asString()));
                        seat = String.join(", ", seats);
                    }
                    String guardian = p.path("guardian").isString() ? p.path("guardian").asString() : null;
                    if (!name.isBlank()) out.add(new OrderPaidEvent.Passenger(name.trim(), seat, guardian));
                }
            } catch (RuntimeException e) {
                out.clear();
            }
        }
        if (out.isEmpty() && i.getVertical() != OrderItemVertical.BUS) {
            String name = ((i.getPassengerFirstName() == null ? "" : i.getPassengerFirstName().trim()) + " "
                    + (i.getPassengerLastName() == null ? "" : i.getPassengerLastName().trim())).trim();
            String seat = i.getVertical() == OrderItemVertical.FLIGHT && i.getSeatNumber() != null && !i.getSeatNumber().isBlank()
                    ? i.getSeatNumber().trim() : null;
            if (!name.isEmpty()) out.add(new OrderPaidEvent.Passenger(name, seat));
        }
        return out.isEmpty() ? null : out;
    }

    private static final java.time.format.DateTimeFormatter DMY_HM = java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");

    /**
     * PERSONA-FIXES 6.4: the cancellation line of the order card, same texts as frontend lib/cancellation.ts orderPolicyText.
     * A DUFFEL item follows the airline's fare rules (DUFFEL-ADAPTER 3.5), not the stored NON_REFUNDABLE snapshot.
     */
    static String cancelRuleText(OrderItem item, java.time.Instant now) {
        if (item.getVertical() == OrderItemVertical.FLIGHT && DUFFEL.equals(item.getSupplier())) {
            return "Havayolunun ücret kurallarına göre iptal ve iade";
        }
        if ("NON_REFUNDABLE".equals(item.getCancellationPolicy())) return "İade edilmez";
        java.time.Instant until = freeCancellationUntil(item);
        if (until != null) {
            if (!until.isAfter(now)) return "İade edilmez (ücretsiz iptal süresi geçti)";
            java.time.ZonedDateTime z = until.atZone(java.time.ZoneId.of("Europe/Istanbul"));
            if (z.getHour() == 0 && z.getMinute() == 0) return z.minusDays(1).format(DMY) + " gün sonuna kadar ücretsiz iptal";
            // y10/y5/i2: rule and date in one sentence, as on every screen
            if ("FREE_UNTIL".equals(item.getCancellationPolicy()) && item.getCancelFreeHoursBefore() != null) {
                String start = item.getVertical() == OrderItemVertical.BUS ? "Kalkıştan " : item.getVertical() == OrderItemVertical.CAR ? "Araç alışından " : "Başlangıçtan ";
                return start + item.getCancelFreeHoursBefore() + " saat öncesine, " + z.format(DMY_HM) + " saatine kadar ücretsiz iptal";
            }
            return z.format(DMY_HM) + " saatine kadar ücretsiz iptal";
        }
        if ("FREE_UNTIL".equals(item.getCancellationPolicy()) && item.getCancelFreeHoursBefore() != null) {
            return "Başlangıçtan " + item.getCancelFreeHoursBefore() + " saat öncesine kadar ücretsiz iptal";
        }
        return "Hizmet başlangıcına kadar ücretsiz iptal";
    }

    private void confirmHold(OrderItem item) {
        if (item.getFulfillmentRef() == null) return;
        switch (item.getVertical()) {
            case HOTEL -> hotelHoldClient.confirm(item.getFulfillmentRef());
            case CAR -> carHoldClient.confirm(item.getFulfillmentRef());
            case BUS -> busHoldClient.confirm(item.getFulfillmentRef());
            case TOUR -> tours().confirm(item.getFulfillmentRef());
            case FLIGHT -> {
                // confirm issues the ticket (PNR + e-ticket number), copy them onto the item
                FlightHoldClient.HoldDto ticketed;
                try {
                    ticketed = flightHoldClient.confirm(item.getFulfillmentRef()).data();
                } catch (FlightRejectedException e) {
                    if (!DUFFEL.equals(item.getSupplier())) throw e;
                    throw new FlightRejectedException(e.getFlightStatus(), e.getCode(), ticketFailureText(e.getCode()));
                }
                applyFlight(item, ticketed);
                // fox 08.12: unknown outcome at Duffel: the item stays paid and PENDING, the seat service reports the result
                if ("TICKETING_UNKNOWN".equals(ticketed.status())) item.setTicketingStatus(TICKETING_PENDING);
                orderItemRepository.save(item);
            }
        }
    }

    static final String DUFFEL = "DUFFEL";
    static final String TICKETING_PENDING = "PENDING";
    /** fox 08.12: shown while a DUFFEL ticket is being issued (no screen text here, API field only). */
    static final String TICKETING_PENDING_TEXT = "Biletiniz kesiliyor. Birkaç dakika içinde e-postayla bildireceğiz.";

    @Override
    public TicketingResult ticketingOutcome(UUID holdId, String status, String pnr, String ticketNumber, String airline,
                                            String failureCode, BigDecimal seatsRefundAmount) {
        OrderItem item = orderItemRepository.findByFulfillmentRef(holdId).stream()
                .filter(i -> i.getTicketingStatus() != null).findFirst().orElse(null);
        if (item == null) return new TicketingResult(null, null, false, null);
        Order order = findOrThrow(item.getOrderId());
        if (TICKETING_PENDING.equals(item.getTicketingStatus())) {
            if ("CONFIRMED".equals(status)) {
                item.setPnr(pnr);
                item.setTicketNumber(ticketNumber);
                if (airline != null && !airline.isBlank()) item.setAirlineName(airline.trim());
                if (seatsRefundAmount != null && seatsRefundAmount.signum() > 0) item.setSeatRefundAmount(seatsRefundAmount);
                item.setTicketingStatus("TICKETED");
                orderItemRepository.saveAndFlush(item);
                FlightTicketingEvent ticketed = ticketingEvent(FlightTicketingEvent.TICKETED, order, item); // "Biletiniz kesildi"
                ticketed.setSeatRefundAmount(seatCustomerRefund(item));
                eventPublisher.publishFlightTicketing(ticketed);
            } else {
                item.setTicketingStatus("FAILED");
                item.setCancelOutcome("REFUND");
                item.setRefundAmount(item.getNetAmount() != null ? item.getNetAmount() : item.getSubtotal());
                item.setCarrierCancelled(true); // Waylo failed: the service fee goes back too (D81)
                CancelFacts.mark(item, CancelFacts.WAYLO, null); // D139
                orderItemRepository.saveAndFlush(item);
                paymentEscrowClient.refund(item.getId()); // HELD -> REFUNDED, idempotent
                pricingApplier.returnLoyalty(order.getId(), item, item.getRefundAmount());
                List<OrderItem> all = orderItemRepository.findByOrderId(order.getId());
                if (all.stream().allMatch(i -> i.getCancelOutcome() != null)) {
                    order.setStatus(OrderStatus.CANCELLED);
                    order = orderRepository.saveAndFlush(order);
                }
                BigDecimal fee = item.getServiceFeeAmount() == null ? BigDecimal.ZERO : item.getServiceFeeAmount();
                FlightTicketingEvent e = ticketingEvent(FlightTicketingEvent.FAILED, order, item); // "Biletiniz kesilemedi"
                e.setRefundAmount(item.getRefundAmount().add(fee));
                e.setCancelReason(ticketFailureText(failureCode));
                eventPublisher.publishFlightTicketing(e);
            }
        }
        boolean failed = "FAILED".equals(item.getTicketingStatus());
        CarrierFee fee = failed && item.getServiceFeeAmount() != null && item.getServiceFeeAmount().signum() > 0
                ? new CarrierFee(item.getId(), item.getServiceFeeAmount()) : null;
        boolean ticketed = "TICKETED".equals(item.getTicketingStatus());
        return new TicketingResult(order.getId(), item.getId(), ticketed, fee,
                ticketed ? item.getSeatRefundAmount() : null);
    }

    /** The late ticketing mail's facts: PNR, e-tickets, flown segments, carrier, test mode (fox 08.12). */
    static FlightTicketingEvent ticketingEvent(String type, Order order, OrderItem item) {
        FlightTicketingEvent e = new FlightTicketingEvent(type);
        e.setOrderId(order.getId());
        e.setOrderItemId(item.getId());
        e.setCustomerId(order.getCustomerId());
        e.setCurrency(order.getCurrency());
        e.setPnr(item.getPnr());
        e.setTicketNumbers(ticketNumbers(item.getTicketNumber()));
        e.setAirline(item.getAirlineName());
        e.setTestMode(item.isTestMode());
        List<FlightTicketingEvent.Segment> segments = new java.util.ArrayList<>();
        tools.jackson.databind.JsonNode json = taxLines(item.getFlightSegmentsJson());
        if (json != null && json.isArray()) {
            for (tools.jackson.databind.JsonNode s : json) {
                segments.add(new FlightTicketingEvent.Segment(text(s, "flightNumber"), text(s, "carrierName"),
                        text(s, "departureAirport"), text(s, "arrivalAirport"), text(s, "departureTime"), text(s, "arrivalTime")));
            }
        }
        if (segments.isEmpty() && item.getFlightNumber() != null) {
            segments.add(new FlightTicketingEvent.Segment(item.getFlightNumber(), item.getAirlineName(), null, null,
                    item.getDepartureAt() == null ? null : item.getDepartureAt().toString(),
                    item.getArrivalAt() == null ? null : item.getArrivalAt().toString()));
        }
        e.setFlightSegments(segments);
        return e;
    }

    private static String text(tools.jackson.databind.JsonNode n, String field) {
        tools.jackson.databind.JsonNode v = n.get(field);
        return v == null || v.isNull() ? null : v.asString();
    }

    /** i6: the first segment's departureLocal of the stored itinerary, null for older items. */
    static String localDeparture(OrderItem i) {
        String json = i.getFlightSegmentsJson();
        if (json == null || json.isBlank()) return null;
        try {
            tools.jackson.databind.JsonNode n = tools.jackson.databind.json.JsonMapper.builder().build().readTree(json);
            tools.jackson.databind.JsonNode v = n.isArray() && !n.isEmpty() ? n.get(0).get("departureLocal") : null;
            return v == null || v.isNull() ? null : v.asString();
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Customer text of a DUFFEL ticket that could not be issued after payment (DUFFEL-ADAPTER-CONTRACT.md 3.3). */
    static String ticketFailureText(String code) {
        String reason = switch (code == null ? "" : code) {
            case "FARE_CHANGED" -> "uçuşun fiyatı değişti";
            case "OFFER_EXPIRED" -> "teklifin süresi doldu";
            case "SCHEDULE_CHANGED" -> "uçuşun saatleri değişti";
            case "PASSENGER_DATA_INVALID" -> "yolcu bilgileri havayolu tarafından kabul edilmedi";
            case "SUPPLIER_BALANCE_INSUFFICIENT" -> "havayoluna ödeme şu an yapılamıyor";
            default -> "havayoluna şu an ulaşılamıyor";
        };
        return "Bilet kesilemedi: " + reason + ". Ödemeniz iade edildi.";
    }

    /**
     * IYZICO-CONTRACT.md 9.1: stopaj base of the item. An item sold at gross while pricing was down has no tax lines: they
     * are fetched right before the base is computed; if pricing still does not answer the base is the sale price (WARN once).
     */
    private BigDecimal withholdingBase(OrderItem i) {
        if (i.getVertical() != OrderItemVertical.FLIGHT && pricingApplier != null) pricingApplier.ensureTaxLines(i);
        return WithholdingBase.of(i.getVertical(), i.getGrossAmount() != null ? i.getGrossAmount() : i.getSubtotal(),
                i.getDiscountAmount(), i.getDiscountFundedBy(), i.getTaxLinesJson());
    }

    private InternalOrderResponse toInternal(Order order, List<OrderItem> items) {
        return new InternalOrderResponse(order.getId(), order.getCustomerId(), order.getStatus().name(), order.getCurrency(),
                order.getTotalAmount(),
                items.stream().map(i -> new InternalOrderResponse.Item(i.getId(), i.getVertical().name(),
                        i.getSupplierOrganizationId(), i.getSubtotal(), i.getCurrency(),
                        i.getGrossAmount() != null ? i.getGrossAmount() : i.getSubtotal(),
                        i.getDiscountAmount() != null ? i.getDiscountAmount() : BigDecimal.ZERO,
                        i.getDiscountFundedBy(), i.getServiceFeeAmount(), i.getOpenTicketSourceOrderId(), i.getOpenTicketAmount(),
                        i.getVertical() == OrderItemVertical.FLIGHT ? i.getSupplier() : null,
                        TICKETING_PENDING.equals(i.getTicketingStatus()),
                        withholdingBase(i),
                        TICKETING_PENDING.equals(i.getTicketingStatus()) ? null : i.getSeatRefundAmount(), i.getHotelId())).toList(),
                order.getStatus() == OrderStatus.CONFIRMED
                        ? items.stream().filter(i -> "REFUND".equals(i.getCancelOutcome())).map(OrderItem::getId).toList()
                        : List.of());
    }

    private void requireIdentity(UUID actorUserId) {
        if (actorUserId == null) {
            throw new AuthenticationRequiredException("Authentication required");
        }
    }

    private void requireOwner(UUID actorUserId, Order order) {
        if (!order.getCustomerId().equals(actorUserId)) {
            throw new AccessDeniedException("Order does not belong to the authenticated customer");
        }
    }

    /** Turkish label for a car-rental-service CarCategory name (shown to customers on orders and vouchers). */
    static String carCategoryLabel(String category) {
        if (category == null) return "";
        return switch (category) {
            case "ECONOMY" -> "Ekonomi";
            case "COMPACT" -> "Kompakt";
            case "MIDSIZE" -> "Orta";
            case "FULLSIZE" -> "Büyük";
            case "SUV" -> "SUV";
            case "MINIVAN" -> "Minivan";
            case "VAN" -> "Van";
            case "LUXURY" -> "Lüks";
            default -> category;
        };
    }

    private Order findOrThrow(UUID orderId) {
        return orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", orderId));
    }

    private OrderResponse toResponse(Order order, List<OrderItem> items) {
        return toResponse(order, items, splitRepository.existsById(order.getId()));
    }

    private OrderResponse toResponse(Order order, List<OrderItem> items, boolean hasSplit) {
        // DECISIONS-3112 8.2/8.4: the live departure of the TOUR items, one read per order and none without a tour
        java.util.Map<UUID, com.waylo.packagebookingservice.dto.TourDepartureFacts> tourFacts = tourHoldService == null ? java.util.Map.of()
                : tourHoldService.departureFacts(items.stream().filter(i -> i.getVertical() == OrderItemVertical.TOUR && i.getFulfillmentRef() != null)
                        .map(OrderItem::getFulfillmentRef).toList());
        List<OrderItemResponse> itemResponses = items.stream()
                .map(i -> toItemResponse(i, i.getFulfillmentRef() == null ? null : tourFacts.get(i.getFulfillmentRef())))
                .toList();
        return new OrderResponse(
                order.getId(),
                order.getCustomerId(),
                order.getStatus(),
                order.getCurrency(),
                order.getQuoteId(),
                order.getTotalAmount(),
                order.getNotes(),
                order.getVersion(),
                itemResponses,
                order.getCreatedAt(),
                order.getUpdatedAt(),
                order.getHoldExpiresAt(),
                false,
                null,
                hasSplit,
                order.getCuratedPackageId(),
                order.getPaidAt()
        );
    }

    private static final java.util.regex.Pattern GUEST_NAME = java.util.regex.Pattern.compile("^[\\p{L} '\\-]+$");

    /** Optional guest name: null/blank becomes null, otherwise trimmed, 1-80 chars of letters, spaces, hyphen, apostrophe. */
    static String guestName(String raw, String field) {
        if (raw == null || raw.isBlank()) return null;
        String v = raw.trim();
        if (v.length() > 80 || !GUEST_NAME.matcher(v).matches()) {
            throw new com.waylo.packagebookingservice.exception.GuestNameInvalidException(
                    field + " must be 1-80 letters, spaces, hyphens or apostrophes");
        }
        return v;
    }

    private static void applyGuests(OrderItem item, HotelHoldClient.HoldDto hold, String first, String last) {
        item.setAdults(hold.adults());
        item.setChildrenCount(hold.childrenAges() == null ? null : hold.childrenAges().size());
        item.setRoomGuestsJson(hold.roomGuests() == null || hold.roomGuests().isEmpty() ? null
                : TAX_MAPPER.writeValueAsString(hold.roomGuests()));
        item.setPassengerFirstName(first);
        item.setPassengerLastName(last);
    }

    private static final java.time.format.DateTimeFormatter DMY = java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy");

    /** "Hotel · Room type · 27.11.2026-29.11.2026, 2 gece, 1 oda"; missing names are left out. */
    static String hotelDescription(HotelHoldClient.HoldDto hold) {
        StringBuilder sb = new StringBuilder();
        if (hold.hotelName() != null && !hold.hotelName().isBlank()) sb.append(hold.hotelName().trim()).append(" · ");
        if (hold.roomTypeName() != null && !hold.roomTypeName().isBlank()) sb.append(hold.roomTypeName().trim()).append(" · ");
        return sb.append(hold.checkIn().format(DMY)).append("-").append(hold.checkOut().format(DMY)).append(", ")
                .append(hold.nights()).append(" gece, ").append(hold.rooms()).append(" oda").toString();
    }

    private static java.time.Instant freeCancellationUntil(OrderItem item) {
        if ("NON_REFUNDABLE".equals(item.getCancellationPolicy())) return null;
        java.time.Instant start = CancellationPolicyResolver.serviceStart(item);
        if (start == null) return null;
        if ("FREE_UNTIL".equals(item.getCancellationPolicy()) && item.getCancelFreeHoursBefore() != null) {
            return start.minus(java.time.Duration.ofHours(item.getCancelFreeHoursBefore()));
        }
        return "FREE_CANCELLATION".equals(item.getCancellationPolicy()) ? start : null;
    }

    private OrderItemResponse toItemResponse(OrderItem item, com.waylo.packagebookingservice.dto.TourDepartureFacts tourFacts) {
        return new OrderItemResponse(
                item.getId(),
                item.getOrderId(),
                item.getVertical(),
                item.getSupplierOrganizationId(),
                item.getProductRef(),
                item.getFulfillmentRef(),
                item.getDescription(),
                item.getUnitAmount(),
                item.getQuantity(),
                item.getSubtotal(),
                item.getCurrency(),
                item.getCreatedAt(),
                item.getPickupAt(),
                item.getReturnAt(),
                item.getVertical() == OrderItemVertical.FLIGHT
                        ? new FlightItemDetails(item.getFlightNumber(), item.getDepartureAt(), item.getArrivalAt(), item.getSeatNumber(),
                                item.getPassengerFirstName(), item.getPassengerLastName(), item.getPnr(),
                                item.getTicketNumber(), item.getSupplier(), item.getPassengerIdentityType(),
                                PassengerIdentity.mask(item.getPassengerIdentityType(), item.getPassengerIdentityNumber()),
                                item.getPassengerNationality(), item.getAirlineName(), ticketNumbers(item.getTicketNumber()),
                                taxLines(item.getFlightSegmentsJson()), item.getConditionsOfCarriageUrl(),
                                duffelPassengers(item))
                        : null,
                item.getGrossAmount() != null ? item.getGrossAmount() : item.getSubtotal(),
                item.getDiscountAmount() != null ? item.getDiscountAmount() : BigDecimal.ZERO,
                item.getDiscountFundedBy(),
                item.getNetAmount() != null ? item.getNetAmount() : item.getSubtotal(),
                item.getTaxAmount(),
                item.getPromoCode(),
                item.getCancellationPolicy(),
                item.getCancelFreeHoursBefore(),
                item.getCancelOutcome(),
                item.getRefundAmount(),
                freeCancellationUntil(item),
                item.getAdults(),
                item.getChildrenCount(),
                item.getVertical() == OrderItemVertical.HOTEL ? item.getPassengerFirstName() : null,
                item.getVertical() == OrderItemVertical.HOTEL ? item.getPassengerLastName() : null,
                taxLines(item.getTaxLinesJson()),
                item.getOpenTicketCode(),
                item.getServiceFeeAmount(),
                item.getLoyaltyPoints(),
                item.isInternational(),
                item.getVertical() == OrderItemVertical.FLIGHT && item.isInternational() ? INTERNATIONAL_TAX_NOTE : null,
                item.getTicketingStatus(),
                TICKETING_PENDING.equals(item.getTicketingStatus()) ? TICKETING_PENDING_TEXT : null,
                item.isTestMode(),
                item.getVertical() == OrderItemVertical.HOTEL ? item.getCheckIn() : null,
                item.getVertical() == OrderItemVertical.HOTEL ? item.getCheckOut() : null,
                item.getVertical() == OrderItemVertical.HOTEL ? item.getHotelId() : null,
                item.getVertical() == OrderItemVertical.CAR ? item.getProductRef() : null,
                item.getVertical() == OrderItemVertical.CAR ? item.getReturnBranchId() : null,
                item.getTourId(), item.getTourAgencyName(), item.getTourTursabNumber(),
                item.getVertical() == OrderItemVertical.TOUR ? tourTravellers(item) : null, item.getTourMeetingPoint(),
                item.getVertical() == OrderItemVertical.HOTEL ? taxLines(item.getRoomGuestsJson()) : null,
                item.getVertical() == OrderItemVertical.TOUR ? tourFacts : null,
                item.getVertical() == OrderItemVertical.TOUR ? taxLines(item.getTourSaleJson()) : null,
                item.getCancelledBy(), item.getCancelReason(), item.getCancelledAt()
        );
    }

    private static tools.jackson.databind.JsonNode tourTravellers(OrderItem item) {
        if (item.getTourPassengersJson() == null || item.getTourPassengersJson().isBlank()) return null;
        try {
            return PASSENGERS_MAPPER.readTree(item.getTourPassengersJson());
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** D93, same text as pricing-service TaxService.INTERNATIONAL_NOTE. */
    static final String INTERNATIONAL_TAX_NOTE = "Uluslararası taşımacılık KDV'den istisnadır (KDV Kanunu md. 14).";

    private static List<String> ticketNumbers(String joined) {
        if (joined == null || joined.isBlank()) return null;
        return java.util.Arrays.stream(joined.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static final tools.jackson.databind.json.JsonMapper TAX_MAPPER = tools.jackson.databind.json.JsonMapper.builder().build();

    private static java.util.List<OrderPaidEvent.TaxLine> paidTaxLines(String json) {
        tools.jackson.databind.JsonNode n = taxLines(json);
        if (n == null || !n.isArray() || n.size() == 0) return null;
        java.util.List<OrderPaidEvent.TaxLine> out = new java.util.ArrayList<>();
        for (tools.jackson.databind.JsonNode t : n) {
            if (t.hasNonNull("type") && t.hasNonNull("amount")) out.add(new OrderPaidEvent.TaxLine(t.get("type").asString(), t.get("amount").decimalValue()));
        }
        return out.isEmpty() ? null : out;
    }

    private static tools.jackson.databind.JsonNode taxLines(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return TAX_MAPPER.readTree(json);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
