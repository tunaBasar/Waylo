package com.waylo.crmservice.service;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * DECISIONS-3112-CONTRACT 7.4 passenger list reader, pure. Input: the bytes of a CSV file or pasted text, UTF-8 (with or
 * without BOM) or Windows-1254; separator comma, semicolon or tab (taken from the header row); double quotes allowed.
 * Columns of the template (header names, any order, case and Turkish letters tolerated):
 * Ad, Soyad, Doğum tarihi, Cinsiyet, T.C. kimlik no, Pasaport no, Uyruk and the optional Oda (D151, a number or a short
 * name of at most 12 characters, empty = no room yet). Each row is checked: name, birth date in the
 * past, gender, T.C. number with checksum or a passport number with nationality. Error texts never repeat the value.
 */
public final class PassengerListReader {

    public static final String TEMPLATE = "Ad;Soyad;Doğum tarihi;Cinsiyet;T.C. kimlik no;Pasaport no;Uyruk;Oda\r\n"
            + "Ayşe;Yılmaz;14.05.1990;K;;;TR;1\r\n";
    public static final int MAX_ROWS = 500;

    private static final Charset CP1254 = Charset.forName("windows-1254");
    private static final DateTimeFormatter TR_DATE = DateTimeFormatter.ofPattern("d.M.uuuu").withResolverStyle(java.time.format.ResolverStyle.STRICT);
    private static final Locale TR = Locale.forLanguageTag("tr-TR");

    private PassengerListReader() {}

    /** One read passenger. identityType TCKN or PASSPORT. */
    public record Passenger(String firstName, String lastName, LocalDate birthDate, String gender, String identityType,
                            String identityNumber, String nationality, String room) {
        public Passenger(String firstName, String lastName, LocalDate birthDate, String gender, String identityType,
                         String identityNumber, String nationality) {
            this(firstName, lastName, birthDate, gender, identityType, identityNumber, nationality, null);
        }

        public Passenger withRoom(String r) {
            return new Passenger(firstName, lastName, birthDate, gender, identityType, identityNumber, nationality, r);
        }
    }

    /** line: 1-based line in the file (the header is line 1). passenger is null when errors is not empty. */
    public record Row(int line, Passenger passenger, List<String> errors) {}

    public record Result(List<Row> rows, List<String> fileErrors) {
        public boolean ok() {
            return fileErrors.isEmpty() && !rows.isEmpty() && rows.stream().allMatch(r -> r.errors().isEmpty());
        }
        public List<Passenger> passengers() {
            return rows.stream().map(Row::passenger).toList();
        }
    }

    /** UTF-8 when the bytes are valid UTF-8, else Windows-1254 (Excel "CSV" on a Turkish Windows). BOM removed. */
    public static String decode(byte[] bytes) {
        if (bytes == null) return "";
        int off = bytes.length >= 3 && (bytes[0] & 0xff) == 0xEF && (bytes[1] & 0xff) == 0xBB && (bytes[2] & 0xff) == 0xBF ? 3 : 0;
        ByteBuffer buf = ByteBuffer.wrap(bytes, off, bytes.length - off);
        try {
            return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(buf).toString();
        } catch (CharacterCodingException e) {
            return new String(bytes, off, bytes.length - off, CP1254);
        }
    }

    public static Result read(byte[] bytes, LocalDate today) {
        return read(decode(bytes), today);
    }

    public static Result read(String text, LocalDate today) {
        List<String> fileErrors = new ArrayList<>();
        List<Row> rows = new ArrayList<>();
        String t = text == null ? "" : text.replace("\uFEFF", "");
        String[] lines = t.split("\r\n|\n|\r", -1);
        int headerIdx = -1;
        for (int i = 0; i < lines.length; i++) if (!lines[i].isBlank()) { headerIdx = i; break; }
        if (headerIdx < 0) {
            fileErrors.add("Liste boş. Şablondaki başlık satırını ve en az bir yolcu satırını ekleyin.");
            return new Result(rows, fileErrors);
        }
        char sep = separator(lines[headerIdx]);
        List<String> header = split(lines[headerIdx], sep);
        int cFirst = -1, cLast = -1, cBirth = -1, cGender = -1, cTckn = -1, cPassport = -1, cNat = -1, cRoom = -1;
        for (int i = 0; i < header.size(); i++) {
            String h = key(header.get(i));
            if (h.equals("ad") || h.equals("adi")) cFirst = i;
            else if (h.equals("soyad") || h.equals("soyadi")) cLast = i;
            else if (h.startsWith("dogum")) cBirth = i;
            else if (h.startsWith("cinsiyet")) cGender = i;
            else if (h.startsWith("tc") || h.contains("kimlik")) cTckn = i;
            else if (h.startsWith("pasaport")) cPassport = i;
            else if (h.startsWith("uyruk")) cNat = i;
            else if (h.equals("oda") || h.startsWith("odano") || h.startsWith("odaad")) cRoom = i;
        }
        if (cFirst < 0 || cLast < 0 || cBirth < 0 || cGender < 0 || (cTckn < 0 && cPassport < 0)) {
            fileErrors.add("Başlık satırı şablona uymuyor. Gerekli sütunlar: Ad, Soyad, Doğum tarihi, Cinsiyet ve T.C. kimlik no ya da Pasaport no.");
            return new Result(rows, fileErrors);
        }
        for (int i = headerIdx + 1; i < lines.length; i++) {
            if (lines[i].isBlank()) continue;
            if (rows.size() >= MAX_ROWS) {
                fileErrors.add("Bir listede en fazla " + MAX_ROWS + " yolcu olabilir.");
                break;
            }
            List<String> cells = split(lines[i], sep);
            rows.add(row(i + 1, cells, cFirst, cLast, cBirth, cGender, cTckn, cPassport, cNat, cRoom, today));
        }
        if (rows.isEmpty() && fileErrors.isEmpty()) fileErrors.add("Listede yolcu satırı yok.");
        return new Result(rows, fileErrors);
    }

    private static Row row(int line, List<String> c, int cFirst, int cLast, int cBirth, int cGender, int cTckn, int cPassport,
                           int cNat, int cRoom, LocalDate today) {
        List<String> errors = new ArrayList<>();
        String first = squash(cell(c, cFirst));
        String last = squash(cell(c, cLast));
        if (first.length() < 1 || first.length() > 80 || !first.matches("[\\p{L} .'\\-]+")) errors.add("Ad geçerli değil.");
        if (last.length() < 1 || last.length() > 80 || !last.matches("[\\p{L} .'\\-]+")) errors.add("Soyad geçerli değil.");
        LocalDate birth = date(cell(c, cBirth));
        if (birth == null) errors.add("Doğum tarihi geçerli değil (gg.aa.yyyy).");
        else if (birth.isAfter(today) || birth.isBefore(today.minusYears(120))) errors.add("Doğum tarihi geçerli değil.");
        String gender = gender(cell(c, cGender));
        if (gender == null) errors.add("Cinsiyet K ya da E olmalı.");
        String tckn = cell(c, cTckn).replaceAll("\\s", "");
        String passport = cell(c, cPassport).replaceAll("\\s", "").toUpperCase(Locale.ROOT);
        String nat = cell(c, cNat).trim().toUpperCase(Locale.ROOT);
        String type = null;
        String number = null;
        if (!tckn.isEmpty()) {
            if (TravellerIdentity.validTckn(tckn)) { type = TravellerIdentity.TCKN; number = tckn; nat = nat.isEmpty() ? "TR" : nat; }
            else errors.add("T.C. kimlik numarası geçerli değil.");
        } else if (!passport.isEmpty()) {
            if (!passport.matches("[A-Z0-9]{5,20}")) errors.add("Pasaport numarası geçerli değil.");
            else { type = TravellerIdentity.PASSPORT; number = passport; }
            if (!nat.matches("[A-Z]{2}")) errors.add("Pasaportlu yolcu için uyruk iki harfli ülke kodu olmalı (ör. DE).");
        } else {
            errors.add("T.C. kimlik numarası ya da pasaport numarası gerekir.");
        }
        if (nat.isEmpty()) nat = "TR";
        if (!nat.matches("[A-Z]{2}") && errors.isEmpty()) errors.add("Uyruk iki harfli ülke kodu olmalı.");
        String room = room(cell(c, cRoom));
        if (room != null && !validRoom(room)) errors.add(ROOM_ERROR);
        Passenger p = errors.isEmpty() ? new Passenger(first, last, birth, gender, type, number, nat, room) : null;
        return new Row(line, p, List.copyOf(errors));
    }

    public static final String ROOM_ERROR = "Oda bir numara ya da en fazla 12 karakterlik kısa bir ad olmalı.";

    /** Trimmed, spaces squashed, a leading zero of a number removed ("01" is room "1"); empty gives null. */
    public static String room(String s) {
        if (s == null) return null;
        String v = squash(s);
        if (v.isEmpty()) return null;
        if (v.matches("\\d{1,6}")) v = String.valueOf(Integer.parseInt(v));
        return v;
    }

    public static boolean validRoom(String room) {
        return room != null && room.length() <= 12 && room.matches("[\\p{L}0-9 .\\-]+");
    }

    static char separator(String header) {
        int tabs = count(header, '\t'), semis = count(header, ';'), commas = count(header, ',');
        if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
        if (semis >= commas && semis > 0) return ';';
        return ',';
    }

    private static int count(String s, char ch) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) == ch) n++;
        return n;
    }

    /** Splits one line; "a""b" inside quotes is a quote. */
    static List<String> split(String line, char sep) {
        List<String> out = new ArrayList<>();
        StringBuilder sb = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (quoted) {
                if (ch == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') { sb.append('"'); i++; }
                    else quoted = false;
                } else sb.append(ch);
            } else if (ch == '"') quoted = true;
            else if (ch == sep) { out.add(sb.toString()); sb.setLength(0); }
            else sb.append(ch);
        }
        out.add(sb.toString());
        return out;
    }

    private static String cell(List<String> c, int i) {
        return i < 0 || i >= c.size() || c.get(i) == null ? "" : c.get(i).trim();
    }

    private static String squash(String s) {
        return s.trim().replaceAll("\\s+", " ");
    }

    /** Header key: lower case without Turkish letters, dots and spaces ("T.C. kimlik no" gives "tckimlikno"). */
    static String key(String h) {
        String s = h.trim().toLowerCase(TR).replace('ı', 'i').replace('ğ', 'g').replace('ü', 'u').replace('ş', 's')
                .replace('ö', 'o').replace('ç', 'c');
        return s.replaceAll("[^a-z0-9]", "");
    }

    static LocalDate date(String s) {
        String v = s.trim();
        if (v.isEmpty()) return null;
        try {
            if (v.matches("\\d{4}-\\d{2}-\\d{2}")) return LocalDate.parse(v);
            return LocalDate.parse(v.replace('/', '.'), TR_DATE);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    static String gender(String s) {
        String v = key(s);
        if (v.equals("k") || v.equals("kadin") || v.equals("female") || v.equals("f")) return "FEMALE";
        if (v.equals("e") || v.equals("erkek") || v.equals("male") || v.equals("m")) return "MALE";
        return null;
    }
}
