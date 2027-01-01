package com.waylo.crmservice.rules;

import com.waylo.crmservice.exception.InvalidRequestException;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/**
 * D134: crm copy of car-rental-service rules/PhotoMetadata (same rule for the photos of a company answer in a dispute).
 * Removes metadata from a car return photo before it is stored: the customer and admins download it, and EXIF can carry
 * the GPS position and the camera owner (abuse check 01.01.2027). Twin of package-booking TourPhotoMetadata. Same segments as hotel-service MediaFiles: JPEG APP1 (EXIF/XMP), APP13
 * (IPTC) and COM; PNG eXIf/tEXt/zTXt/iTXt/tIME; WebP EXIF and XMP chunks (VP8X flags cleared, RIFF size rewritten).
 * A file that does not parse is refused (400 CORRUPT_IMAGE) instead of being stored with its metadata.
 */
public final class PhotoMetadata {

    private PhotoMetadata() {}

    public static byte[] strip(byte[] c, String contentType) {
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

    private static InvalidRequestException corrupt() {
        return new InvalidRequestException("CORRUPT_IMAGE", "Fotoğraf okunamadı, başka bir fotoğraf seçin.");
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
            if (marker == 0xE1 && exifId(c, i + 4, i + 2 + len)) {
                int o = orientation(c, i + 10, i + 2 + len);
                if (o > 0) out.writeBytes(orientationApp1(o)); // keep only the orientation
            } else if (marker != 0xE1 && marker != 0xED && marker != 0xFE) {
                out.write(c, i, 2 + len);
            }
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
        int keptOrientation = 0, vp8xAt = -1;
        int i = 12;
        while (i + 8 <= end) {
            String type = new String(c, i, 4, StandardCharsets.ISO_8859_1);
            long len = le32(c, i + 4);
            long padded = len + (len & 1);
            if (i + 8 + len > end) throw corrupt();
            if (type.equals("EXIF")) {
                int at = i + 8, stop = (int) Math.min(i + 8 + len, end);
                int o = orientation(c, exifId(c, at, stop) ? at + 6 : at, stop);
                if (o > 0) keptOrientation = o;
            } else if (!type.equals("XMP ")) {
                int chunkLen = (int) Math.min(8 + padded, end - i);
                byte[] chunk = new byte[chunkLen];
                System.arraycopy(c, i, chunk, 0, chunkLen);
                if (type.equals("VP8X") && chunkLen > 8) {
                    chunk[8] = (byte) (chunk[8] & ~(0x08 | 0x04));
                    vp8xAt = body.size() + 8;
                }
                body.write(chunk, 0, chunk.length);
            }
            i += 8 + (int) padded;
        }
        if (keptOrientation > 0 && vp8xAt >= 0) { // WebP may carry EXIF only in a VP8X container: keep just the orientation
            byte[] tiff = orientationTiff(keptOrientation);
            body.writeBytes(new byte[] {'E', 'X', 'I', 'F', (byte) tiff.length, 0, 0, 0});
            body.writeBytes(tiff);
            byte[] b = body.toByteArray();
            b[vp8xAt] = (byte) (b[vp8xAt] | 0x08);
            body = new ByteArrayOutputStream(b.length);
            body.writeBytes(b);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(body.size() + 12);
        out.write(new byte[] {'R', 'I', 'F', 'F'}, 0, 4);
        long size = body.size() + 4L;
        for (int k = 0; k < 4; k++) out.write((int) (size >> (8 * k)) & 0xFF);
        out.write(new byte[] {'W', 'E', 'B', 'P'}, 0, 4);
        out.write(body.toByteArray(), 0, body.size());
        return out.toByteArray();
    }


    // ---- the one EXIF tag that is kept: Orientation (0x0112), else an upright phone photo is shown lying on its side

    /** Orientation 2..8 of a TIFF block (EXIF without the "Exif\0\0" prefix), or 0 when absent, 1 or unreadable. */
    static int orientation(byte[] c, int tiff, int end) {
        try {
            if (tiff + 8 > end) return 0;
            boolean le = c[tiff] == 'I' && c[tiff + 1] == 'I';
            if (!le && !(c[tiff] == 'M' && c[tiff + 1] == 'M')) return 0;
            int ifd = tiff + (int) u32(c, tiff + 4, le);
            if (ifd + 2 > end || ifd < tiff) return 0;
            int n = u16(c, ifd, le);
            for (int k = 0; k < n; k++) {
                int e = ifd + 2 + 12 * k;
                if (e + 12 > end) return 0;
                if (u16(c, e, le) == 0x0112) {
                    int v = u16(c, e + 8, le);
                    return v >= 2 && v <= 8 ? v : 0;
                }
            }
        } catch (ArrayIndexOutOfBoundsException ignored) {
            // unreadable: no orientation
        }
        return 0;
    }

    /** A TIFF block with only IFD0 and only the Orientation tag (little endian, 26 bytes). */
    static byte[] orientationTiff(int o) {
        return new byte[] {'I', 'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, (byte) o, 0, 0, 0, 0, 0, 0, 0};
    }

    private static int u16(byte[] c, int o, boolean le) {
        return le ? (c[o] & 0xFF) | ((c[o + 1] & 0xFF) << 8) : ((c[o] & 0xFF) << 8) | (c[o + 1] & 0xFF);
    }

    private static long u32(byte[] c, int o, boolean le) {
        return le ? (c[o] & 0xFFL) | ((c[o + 1] & 0xFFL) << 8) | ((c[o + 2] & 0xFFL) << 16) | ((c[o + 3] & 0xFFL) << 24)
                : ((c[o] & 0xFFL) << 24) | ((c[o + 1] & 0xFFL) << 16) | ((c[o + 2] & 0xFFL) << 8) | (c[o + 3] & 0xFFL);
    }

    private static final byte[] EXIF_ID = {'E', 'x', 'i', 'f', 0, 0};

    private static boolean exifId(byte[] c, int at, int end) {
        if (at + 6 > end) return false;
        for (int k = 0; k < 6; k++) if (c[at + k] != EXIF_ID[k]) return false;
        return true;
    }

    /** The APP1 segment (marker included) that carries only the orientation. */
    private static byte[] orientationApp1(int o) {
        byte[] tiff = orientationTiff(o);
        int len = 2 + EXIF_ID.length + tiff.length;
        byte[] seg = new byte[2 + len];
        seg[0] = (byte) 0xFF;
        seg[1] = (byte) 0xE1;
        seg[2] = (byte) (len >> 8);
        seg[3] = (byte) len;
        System.arraycopy(EXIF_ID, 0, seg, 4, 6);
        System.arraycopy(tiff, 0, seg, 10, tiff.length);
        return seg;
    }

    private static long be32(byte[] c, int o) {
        return ((long) (c[o] & 0xFF) << 24) | ((c[o + 1] & 0xFF) << 16) | ((c[o + 2] & 0xFF) << 8) | (c[o + 3] & 0xFF);
    }

    private static long le32(byte[] c, int o) {
        return ((long) (c[o + 3] & 0xFF) << 24) | ((c[o + 2] & 0xFF) << 16) | ((c[o + 1] & 0xFF) << 8) | (c[o] & 0xFF);
    }
}
