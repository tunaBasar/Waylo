package com.waylo.packagebookingservice.tour;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/**
 * Removes metadata from a tour photo before it is stored: an approved photo is public, and EXIF can carry the GPS position
 * and the camera owner (abuse check 01.01.2027). Same segments as hotel-service MediaFiles: JPEG APP1 (EXIF/XMP), APP13
 * (IPTC) and COM; PNG eXIf/tEXt/zTXt/iTXt/tIME; WebP EXIF and XMP chunks (VP8X flags cleared, RIFF size rewritten).
 * A file that does not parse is refused (400 CORRUPT_IMAGE) instead of being stored with its metadata.
 */
final class TourPhotoMetadata {

    private TourPhotoMetadata() {}

    static byte[] strip(byte[] c, String contentType) {
        try {
            return switch (contentType) {
                case "image/jpeg" -> jpeg(c);
                case "image/png" -> png(c);
                case "image/webp" -> webp(c);
                default -> c;
            };
        } catch (ArrayIndexOutOfBoundsException e) {
            throw corrupt();
        }
    }

    private static TourException corrupt() {
        return new TourException(400, "CORRUPT_IMAGE", "The file is not a valid image");
    }

    private static byte[] jpeg(byte[] c) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(c.length);
        out.write(0xFF);
        out.write(0xD8);
        int i = 2;
        while (i + 2 <= c.length) {
            if ((c[i] & 0xFF) != 0xFF) throw corrupt();
            int marker = c[i + 1] & 0xFF;
            if (marker == 0xFF) { i++; continue; }
            if (marker == 0xD9) { // end of image without scan data (a tiny test file): nothing left to strip
                out.write(0xFF);
                out.write(0xD9);
                return out.toByteArray();
            }
            if (marker == 0xDA) {
                out.write(c, i, c.length - i);
                return out.toByteArray();
            }
            if (i + 4 > c.length) throw corrupt();
            int len = ((c[i + 2] & 0xFF) << 8) | (c[i + 3] & 0xFF);
            if (len < 2 || i + 2 + len > c.length) throw corrupt();
            if (marker != 0xE1 && marker != 0xED && marker != 0xFE) out.write(c, i, 2 + len);
            i += 2 + len;
        }
        throw corrupt();
    }

    private static final Set<String> PNG_DROP = Set.of("eXIf", "tEXt", "zTXt", "iTXt", "tIME");

    private static byte[] png(byte[] c) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(c.length);
        out.write(c, 0, 8);
        int i = 8;
        while (i + 12 <= c.length) {
            long len = be32(c, i);
            if (i + 12L + len > c.length) throw corrupt();
            String type = new String(c, i + 4, 4, StandardCharsets.ISO_8859_1);
            int total = (int) len + 12;
            if (!PNG_DROP.contains(type)) out.write(c, i, total);
            i += total;
            if (type.equals("IEND")) return out.toByteArray();
        }
        throw corrupt();
    }

    private static byte[] webp(byte[] c) {
        long riff = le32(c, 4);
        if (riff + 8 > c.length || riff < 12) throw corrupt();
        int end = (int) riff + 8;
        ByteArrayOutputStream body = new ByteArrayOutputStream(c.length);
        int i = 12;
        while (i + 8 <= end) {
            String type = new String(c, i, 4, StandardCharsets.ISO_8859_1);
            long len = le32(c, i + 4);
            long padded = len + (len & 1);
            if (i + 8 + len > end) throw corrupt();
            if (!type.equals("EXIF") && !type.equals("XMP ")) {
                int chunkLen = (int) Math.min(8 + padded, end - i);
                byte[] chunk = new byte[chunkLen];
                System.arraycopy(c, i, chunk, 0, chunkLen);
                if (type.equals("VP8X") && chunkLen > 8) chunk[8] = (byte) (chunk[8] & ~(0x08 | 0x04));
                body.write(chunk, 0, chunk.length);
            }
            i += 8 + (int) padded;
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(body.size() + 12);
        out.write(new byte[] {'R', 'I', 'F', 'F'}, 0, 4);
        long size = body.size() + 4L;
        for (int k = 0; k < 4; k++) out.write((int) (size >> (8 * k)) & 0xFF);
        out.write(new byte[] {'W', 'E', 'B', 'P'}, 0, 4);
        out.write(body.toByteArray(), 0, body.size());
        return out.toByteArray();
    }

    private static long be32(byte[] c, int o) {
        return ((long) (c[o] & 0xFF) << 24) | ((c[o + 1] & 0xFF) << 16) | ((c[o + 2] & 0xFF) << 8) | (c[o + 3] & 0xFF);
    }

    private static long le32(byte[] c, int o) {
        return ((long) (c[o + 3] & 0xFF) << 24) | ((c[o + 2] & 0xFF) << 16) | ((c[o + 1] & 0xFF) << 8) | (c[o] & 0xFF);
    }
}
