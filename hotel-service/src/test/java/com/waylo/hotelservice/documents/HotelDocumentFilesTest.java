package com.waylo.hotelservice.documents;

import com.waylo.hotelservice.exception.PublicationException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class HotelDocumentFilesTest {

    private static byte[] with(int... magic) {
        byte[] b = new byte[64];
        for (int i = 0; i < magic.length; i++) b[i] = (byte) magic[i];
        return b;
    }

    @Test
    void detectsPdfPngAndJpegByMagicBytes() {
        assertThat(HotelDocumentFiles.detectContentType(with(0x25, 0x50, 0x44, 0x46))).isEqualTo("application/pdf");
        assertThat(HotelDocumentFiles.detectContentType(with(0x89, 0x50, 0x4E, 0x47))).isEqualTo("image/png");
        assertThat(HotelDocumentFiles.detectContentType(with(0xFF, 0xD8, 0xFF))).isEqualTo("image/jpeg");
    }

    @Test
    void otherBytesAre415UnsupportedFileType() {
        assertThatThrownBy(() -> HotelDocumentFiles.detectContentType("MZ not a document".getBytes()))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(415);
                    assertThat(e.getCode()).isEqualTo("UNSUPPORTED_FILE_TYPE");
                });
        assertThatThrownBy(() -> HotelDocumentFiles.detectContentType(with(0x47, 0x49, 0x46, 0x38)))
                .isInstanceOf(PublicationException.class);
    }

    @Test
    void emptyIs400AndOverTenMegabytesIs413() {
        assertThatThrownBy(() -> HotelDocumentFiles.detectContentType(new byte[0]))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(400);
                    assertThat(e.getCode()).isEqualTo("EMPTY_FILE");
                });
        byte[] big = new byte[(int) HotelDocumentFiles.MAX_BYTES + 1];
        big[0] = 0x25;
        assertThatThrownBy(() -> HotelDocumentFiles.detectContentType(big))
                .isInstanceOfSatisfying(PublicationException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(413);
                    assertThat(e.getCode()).isEqualTo("FILE_TOO_LARGE");
                });
    }

    @Test
    void exactlyTenMegabytesIsAccepted() {
        byte[] max = new byte[(int) HotelDocumentFiles.MAX_BYTES];
        max[0] = 0x25;
        max[1] = 0x50;
        max[2] = 0x44;
        max[3] = 0x46;
        assertThat(HotelDocumentFiles.detectContentType(max)).isEqualTo("application/pdf");
    }

    @Test
    void sanitizeNameStripsPathsAndControlCharacters() {
        assertThat(HotelDocumentFiles.sanitizeName("../../etc/passwd")).isEqualTo("passwd");
        assertThat(HotelDocumentFiles.sanitizeName("C:\\x\\belge.pdf")).isEqualTo("belge.pdf");
        assertThat(HotelDocumentFiles.sanitizeName(null)).isEqualTo("document");
        assertThat(HotelDocumentFiles.sanitizeName("a<b>.pdf")).isEqualTo("a_b_.pdf");
    }
}
