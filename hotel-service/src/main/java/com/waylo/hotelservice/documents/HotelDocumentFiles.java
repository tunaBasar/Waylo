package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.exception.PublicationException;

/** Upload validation: PDF, PNG and JPEG only, by magic bytes, up to 10 MB (same rules as the car documents). */
public final class HotelDocumentFiles {

    public static final long MAX_BYTES = 10L * 1024 * 1024;

    private HotelDocumentFiles() { }

    /** Returns the detected content type or throws 400 EMPTY_FILE, 413 FILE_TOO_LARGE or 415 UNSUPPORTED_FILE_TYPE. */
    public static String detectContentType(byte[] content) {
        if (content == null || content.length == 0) {
            throw new PublicationException(400, "EMPTY_FILE", "Uploaded file is empty");
        }
        if (content.length > MAX_BYTES) {
            throw new PublicationException(413, "FILE_TOO_LARGE", "File exceeds the 10 MB limit");
        }
        if (startsWith(content, 0x25, 0x50, 0x44, 0x46)) return "application/pdf";
        if (startsWith(content, 0x89, 0x50, 0x4E, 0x47)) return "image/png";
        if (startsWith(content, 0xFF, 0xD8, 0xFF)) return "image/jpeg";
        throw new PublicationException(415, "UNSUPPORTED_FILE_TYPE", "Only PDF, JPEG and PNG files are accepted");
    }

    /** Strips path parts and control characters from the client supplied name. */
    public static String sanitizeName(String original) {
        String name = original == null ? "" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\"<>:|?*]", "_").trim();
        if (name.isEmpty()) name = "document";
        return name.length() > 200 ? name.substring(name.length() - 200) : name;
    }

    private static boolean startsWith(byte[] c, int... magic) {
        if (c.length < magic.length) return false;
        for (int i = 0; i < magic.length; i++) {
            if ((c[i] & 0xFF) != magic[i]) return false;
        }
        return true;
    }
}
