package com.waylo.packagebookingservice.tour;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Abuse check 01.01.2027: an approved tour photo is public, so its GPS and camera data never reach the store. */
class TourPhotoMetadataTest {

    static String text(byte[] b) { return new String(b, StandardCharsets.ISO_8859_1); }

    static byte[] jpegWithExif() {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xD8});
        byte[] exif = "Exif\0\0GPS 41.0082N 28.9784E".getBytes(StandardCharsets.ISO_8859_1);
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xE1, 0, (byte) (exif.length + 2)});
        o.writeBytes(exif);
        byte[] com = "owner Ali".getBytes(StandardCharsets.ISO_8859_1);
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xFE, 0, (byte) (com.length + 2)});
        o.writeBytes(com);
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xC0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0});
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xDA, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, (byte) 0xFF, (byte) 0xD9});
        return o.toByteArray();
    }

    static void pngChunk(ByteArrayOutputStream o, String type, byte[] data) {
        o.writeBytes(new byte[] {(byte) (data.length >> 24), (byte) (data.length >> 16), (byte) (data.length >> 8), (byte) data.length});
        byte[] t = type.getBytes(StandardCharsets.ISO_8859_1);
        o.writeBytes(t);
        o.writeBytes(data);
        CRC32 crc = new CRC32();
        crc.update(t);
        crc.update(data);
        long v = crc.getValue();
        o.writeBytes(new byte[] {(byte) (v >> 24), (byte) (v >> 16), (byte) (v >> 8), (byte) v});
    }

    static byte[] pngWithText() {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});
        pngChunk(o, "IHDR", new byte[] {0, 0, 0, 10, 0, 0, 0, 10, 8, 2, 0, 0, 0});
        pngChunk(o, "eXIf", "GPS 41.0082N".getBytes(StandardCharsets.ISO_8859_1));
        pngChunk(o, "tEXt", "Author\0Ali".getBytes(StandardCharsets.ISO_8859_1));
        pngChunk(o, "IDAT", new byte[] {1, 2, 3});
        pngChunk(o, "IEND", new byte[0]);
        return o.toByteArray();
    }

    static void riff(ByteArrayOutputStream o, String type, byte[] data) {
        o.writeBytes(type.getBytes(StandardCharsets.ISO_8859_1));
        int n = data.length;
        o.writeBytes(new byte[] {(byte) n, (byte) (n >> 8), (byte) (n >> 16), (byte) (n >> 24)});
        o.writeBytes(data);
        if ((n & 1) == 1) o.write(0);
    }

    static byte[] webpWithExif() {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] vp8x = new byte[10];
        vp8x[0] = 0x08; // EXIF flag
        riff(body, "VP8X", vp8x);
        riff(body, "VP8L", new byte[] {0x2F, 9, 0x40, 2, 0, 0, 0, 0});
        riff(body, "EXIF", "GPS 41.0082N".getBytes(StandardCharsets.ISO_8859_1));
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes("RIFF".getBytes(StandardCharsets.ISO_8859_1));
        int size = body.size() + 4;
        o.writeBytes(new byte[] {(byte) size, (byte) (size >> 8), (byte) (size >> 16), (byte) (size >> 24)});
        o.writeBytes("WEBP".getBytes(StandardCharsets.ISO_8859_1));
        o.writeBytes(body.toByteArray());
        return o.toByteArray();
    }

    @Test
    void jpegLosesExifAndCommentKeepsTheImage() {
        byte[] out = TourPhotoMetadata.strip(jpegWithExif(), "image/jpeg");
        assertThat(text(out)).doesNotContain("GPS").doesNotContain("owner Ali");
        assertThat(out[0] & 0xFF).isEqualTo(0xFF);
        assertThat(out[1] & 0xFF).isEqualTo(0xD8);
        assertThat(text(out)).contains(text(new byte[] {(byte) 0xFF, (byte) 0xC0})).contains(text(new byte[] {(byte) 0xFF, (byte) 0xDA}));
    }

    @Test
    void pngLosesExifAndTextChunks() {
        byte[] out = TourPhotoMetadata.strip(pngWithText(), "image/png");
        assertThat(text(out)).doesNotContain("GPS").doesNotContain("Author").contains("IHDR").contains("IDAT").endsWith(text(new byte[] {'I', 'E', 'N', 'D', (byte) 0xAE, 0x42, 0x60, (byte) 0x82}));
    }

    @Test
    void webpLosesTheExifChunkFlagAndSizeIsRewritten() {
        byte[] out = TourPhotoMetadata.strip(webpWithExif(), "image/webp");
        assertThat(text(out)).doesNotContain("GPS").doesNotContain("EXIF").contains("VP8L");
        long riff = (out[4] & 0xFF) | ((out[5] & 0xFF) << 8) | ((out[6] & 0xFF) << 16) | ((long) (out[7] & 0xFF) << 24);
        assertThat(riff + 8).isEqualTo(out.length);
        assertThat(out[20] & 0x08).isZero(); // VP8X EXIF flag cleared
    }

    @Test
    void aBrokenFileIsRefusedNotStoredWithItsMetadata() {
        byte[] broken = java.util.Arrays.copyOf(jpegWithExif(), 12);
        assertThatThrownBy(() -> TourPhotoMetadata.strip(broken, "image/jpeg")).isInstanceOf(TourException.class);
    }

    @Test
    void theTinyJpegOfTheLiveScriptsStaysAccepted() {
        byte[] tiny = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F', 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, (byte) 0xFF, (byte) 0xD9};
        assertThat(TourPhotoMetadata.strip(tiny, "image/jpeg")).isEqualTo(tiny);
    }

    /** EXIF of a phone photo: IFD0 with Orientation 6 and a Make tag, then the text "GPS" in the data area (big endian). */
    static byte[] phoneExif() {
        byte[] gps = "GPS 41.0082N".getBytes(StandardCharsets.ISO_8859_1);
        ByteArrayOutputStream t = new ByteArrayOutputStream();
        t.writeBytes(new byte[] {'M', 'M', 0, 42, 0, 0, 0, 8, 0, 2});
        t.writeBytes(new byte[] {0x01, 0x0F, 0, 2, 0, 0, 0, (byte) gps.length, 0, 0, 0, 38}); // Make -> offset 38
        t.writeBytes(new byte[] {0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0}); // Orientation = 6 (rotate 90)
        t.writeBytes(new byte[] {0, 0, 0, 0});
        t.writeBytes(gps);
        return t.toByteArray();
    }

    static byte[] jpegFromPhone() {
        byte[] tiff = phoneExif();
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xD8});
        int len = 2 + 6 + tiff.length;
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xE1, (byte) (len >> 8), (byte) len, 'E', 'x', 'i', 'f', 0, 0});
        o.writeBytes(tiff);
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xC0, 0, 11, 8, 0, 10, 0, 20, 1, 1, 0x11, 0});
        o.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xDA, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, (byte) 0xFF, (byte) 0xD9});
        return o.toByteArray();
    }

    static int orientationOf(byte[] jpeg) {
        for (int i = 2; i + 4 < jpeg.length; i++) {
            if ((jpeg[i] & 0xFF) == 0xFF && (jpeg[i + 1] & 0xFF) == 0xE1) return TourPhotoMetadata.orientation(jpeg, i + 10, jpeg.length);
        }
        return 0;
    }

    @Test
    void anUprightPhonePhotoKeepsItsOrientationAndLosesEverythingElse() {
        byte[] in = jpegFromPhone();
        assertThat(orientationOf(in)).isEqualTo(6); // the phone said: rotate 90
        byte[] out = TourPhotoMetadata.strip(in, "image/jpeg");
        assertThat(orientationOf(out)).isEqualTo(6);
        assertThat(text(out)).doesNotContain("GPS");
        assertThat(out.length).isLessThan(in.length);
    }

    @Test
    void orientationOneOrMissingWritesNoExifAtAll() {
        byte[] out = TourPhotoMetadata.strip(jpegWithExif(), "image/jpeg");
        assertThat(text(out)).doesNotContain("Exif");
    }

    @Test
    void webpKeepsOnlyTheOrientationInsideVp8x() {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] vp8x = new byte[10];
        vp8x[0] = 0x08;
        riff(body, "VP8X", vp8x);
        riff(body, "VP8L", new byte[] {0x2F, 9, 0x40, 2, 0, 0, 0, 0});
        riff(body, "EXIF", phoneExif());
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.writeBytes("RIFF".getBytes(StandardCharsets.ISO_8859_1));
        int size = body.size() + 4;
        o.writeBytes(new byte[] {(byte) size, (byte) (size >> 8), (byte) (size >> 16), (byte) (size >> 24)});
        o.writeBytes("WEBP".getBytes(StandardCharsets.ISO_8859_1));
        o.writeBytes(body.toByteArray());
        byte[] out = TourPhotoMetadata.strip(o.toByteArray(), "image/webp");
        assertThat(text(out)).doesNotContain("GPS").contains("EXIF");
        int at = text(out).indexOf("EXIF") + 8;
        assertThat(TourPhotoMetadata.orientation(out, at, out.length)).isEqualTo(6);
        assertThat(out[20] & 0x08).isEqualTo(0x08); // EXIF flag set again for the kept chunk
        long riff = (out[4] & 0xFF) | ((out[5] & 0xFF) << 8) | ((out[6] & 0xFF) << 16) | ((long) (out[7] & 0xFF) << 24);
        assertThat(riff + 8).isEqualTo(out.length);
    }
}
