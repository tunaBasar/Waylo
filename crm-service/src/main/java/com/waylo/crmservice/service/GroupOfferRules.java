package com.waylo.crmservice.service;

import com.waylo.crmservice.domain.GroupOfferDetails;
import com.waylo.crmservice.domain.GroupRequestExtra;
import com.waylo.crmservice.domain.GroupRequestMessage;
import com.waylo.crmservice.dto.GroupDtos.AgeGroups;
import com.waylo.crmservice.dto.GroupDtos.Institution;
import com.waylo.crmservice.dto.GroupDtos.OfferDetails;
import com.waylo.crmservice.dto.GroupDtos.OfferResponse;
import com.waylo.crmservice.event.GroupRequestUpdatedEvent;
import com.waylo.crmservice.exception.GroupRequestException;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** COMPANY-CUSTOMERS-CONTRACT 1.2, 1.4 and 1.6 checks, pure and static. Messages are the texts the forms show. */
public final class GroupOfferRules {

    public static final Set<String> PAYMENT_METHODS = Set.of("HAVALE", "KART", "VADE", "KAPORA");

    private GroupOfferRules() {}

    /** Optional institution identity and counts per age group; null parts stay null. */
    static GroupRequestExtra extra(Institution inst, AgeGroups g, int adults, int singleAges) {
        String title = null, office = null, taxNo = null, phone = null;
        if (inst != null) {
            title = text(inst.title(), 2, 200, "institution.title", "Unvanı 2 ile 200 karakter arasında yazın.");
            office = text(inst.taxOffice(), 2, 100, "institution.taxOffice", "Vergi dairesini 2 ile 100 karakter arasında yazın.");
            String n = inst.taxNumber() == null ? "" : inst.taxNumber().replaceAll("\\s", "");
            if (!n.isEmpty()) {
                if (!validTaxNumber(n)) {
                    throw GroupRequestException.invalid("institution.taxNumber", "Vergi numarası geçerli değil. Şirketler ve kurumlar 10 haneli vergi numarasını, şahıs şirketleri 11 haneli T.C. kimlik numarasını yazar.");
                }
                taxNo = n;
            }
            String p = inst.phone() == null ? "" : inst.phone().replaceAll("[\\s()\\-.]", "");
            if (!p.isEmpty()) {
                if (!p.matches("^\\+?[0-9]{10,15}$")) throw GroupRequestException.invalid("institution.phone", "Kurum telefon numarası geçerli değil.");
                phone = p;
            }
        }
        Integer infants = null, k36 = null, k712 = null, k1317 = null, seniors = null, girls = null, boys = null, leaders = null;
        if (g != null) {
            infants = count(g.infants(), "ageGroups.infants");
            k36 = count(g.kids3to6(), "ageGroups.kids3to6");
            k712 = count(g.kids7to12(), "ageGroups.kids7to12");
            k1317 = count(g.kids13to17(), "ageGroups.kids13to17");
            seniors = count(g.seniors(), "ageGroups.seniors");
            girls = count(g.girls(), "ageGroups.girls");
            boys = count(g.boys(), "ageGroups.boys");
            leaders = count(g.leaders(), "ageGroups.leaders");
            int everybody = adults + singleAges + n(infants) + n(k36) + n(k712) + n(k1317) + n(seniors);
            if (everybody > 5000) throw GroupRequestException.invalid("ageGroups", "Grup en fazla 5000 kişi olabilir.");
            if (n(girls) + n(boys) > everybody) throw GroupRequestException.invalid("ageGroups.girls", "Kız ve erkek sayısının toplamı grup sayısını aşamaz.");
            if (n(leaders) > adults + n(seniors)) throw GroupRequestException.invalid("ageGroups.leaders", "Öğretmen ya da grup lideri sayısı yetişkin sayısını aşamaz.");
        }
        return new GroupRequestExtra(title, office, taxNo, phone, infants, k36, k712, k1317, seniors, girls, boys, leaders);
    }

    static GroupOfferDetails details(OfferDetails d) {
        if (d == null) return new GroupOfferDetails();
        Integer stars = d.hotelStars();
        if (stars != null && (stars < 1 || stars > 5)) throw GroupRequestException.invalid("details.hotelStars", "Yıldız 1 ile 5 arasında olmalı ya da boş kalmalı.");
        String methods = null;
        if (d.paymentMethods() != null && !d.paymentMethods().isEmpty()) {
            Set<String> set = new LinkedHashSet<>();
            for (String m : d.paymentMethods()) {
                String v = m == null ? "" : m.trim().toUpperCase(Locale.ROOT);
                if (!PAYMENT_METHODS.contains(v)) throw GroupRequestException.invalid("details.paymentMethods", "Ödeme yolu listesinde geçersiz bir seçim var.");
                set.add(v);
            }
            methods = String.join(",", set);
        }
        return new GroupOfferDetails(text(d.hotelName(), 2, 150, "details.hotelName", "Otel adı 2 ile 150 karakter olmalı."), stars,
                text(d.transportCompany(), 2, 150, "details.transportCompany", "Ulaşım firması 2 ile 150 karakter olmalı."),
                block(d.programme(), 4000, "details.programme", "Program en fazla 4000 karakter olabilir."),
                block(d.included(), 2000, "details.included", "Fiyata dahil olanlar en fazla 2000 karakter olabilir."),
                block(d.excluded(), 2000, "details.excluded", "Fiyata dahil olmayanlar en fazla 2000 karakter olabilir."),
                block(d.cancellationTerms(), 2000, "details.cancellationTerms", "İptal koşulları en fazla 2000 karakter olabilir."),
                block(d.changeTerms(), 2000, "details.changeTerms", "Değişiklik koşulları en fazla 2000 karakter olabilir."),
                methods,
                block(d.paymentTerms(), 1000, "details.paymentTerms", "Ödeme vadesi en fazla 1000 karakter olabilir."),
                text(d.contactPerson(), 2, 200, "details.contactPerson", "İletişim kişisi 2 ile 200 karakter olmalı."),
                block(d.signing(), 1000, "details.signing", "Sözleşme ve imza en fazla 1000 karakter olabilir."))
                .withHotelId(d.hotelId());
    }

    static GroupRequestMessage.Kind kind(String raw, boolean customer) {
        String v = raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
        Set<String> allowed = customer ? Set.of("QUESTION", "CHANGE", "ANSWER") : Set.of("ANSWER", "OPS_QUESTION");
        if (!allowed.contains(v)) throw GroupRequestException.invalid("kind", "Mesaj türü geçersiz.");
        return GroupRequestMessage.Kind.valueOf(v);
    }

    static GroupRequestUpdatedEvent.OfferSummary summary(OfferResponse o) {
        List<GroupRequestUpdatedEvent.OfferLine> lines = o.lines().stream()
                .map(l -> new GroupRequestUpdatedEvent.OfferLine(l.description(), l.quantity(), l.amount(), l.base(), l.vat(), l.accommodationTax())).toList();
        List<GroupRequestUpdatedEvent.VatLine> vat = o.sums().vat().stream()
                .map(v -> new GroupRequestUpdatedEvent.VatLine(v.rate(), v.amount())).toList();
        return new GroupRequestUpdatedEvent.OfferSummary(o.versionNo(), o.validUntil().toString(), lines, o.sums().base(), vat,
                o.sums().accommodationTax(), o.sums().total(), o.sums().perPerson(), o.sums().people());
    }

    /** 10 digits: VKN with the GİB checksum, 11 digits: T.C. kimlik number (same rules as the order invoice). */
    static boolean validTaxNumber(String value) {
        if (value == null) return false;
        if (value.length() == 11) return TravellerIdentity.validTckn(value);
        if (!value.matches("[0-9]{10}")) return false;
        int sum = 0;
        for (int i = 0; i < 9; i++) {
            int t = (value.charAt(i) - '0' + 9 - i) % 10;
            int v = (int) ((t * (1L << (9 - i))) % 9);
            if (t != 0 && v == 0) v = 9;
            sum += v;
        }
        return (10 - sum % 10) % 10 == value.charAt(9) - '0';
    }

    private static Integer count(Integer v, String field) {
        if (v == null) return null;
        if (v < 0 || v > 2000) throw GroupRequestException.invalid(field, "Her sayı 0 ile 2000 arasında olmalı.");
        return v;
    }

    private static int n(Integer v) { return v == null ? 0 : v; }

    private static String text(String raw, int min, int max, String field, String message) {
        String v = raw == null ? "" : raw.trim().replaceAll("[ \\t]+", " ");
        if (v.isEmpty()) return null;
        if (v.length() < min || v.length() > max) throw GroupRequestException.invalid(field, message);
        return v;
    }

    /** Multi-line text: line breaks stay, blanks around are removed. */
    private static String block(String raw, int max, String field, String message) {
        String v = raw == null ? "" : raw.strip();
        if (v.isEmpty()) return null;
        if (v.length() > max) throw GroupRequestException.invalid(field, message);
        return v;
    }
}
