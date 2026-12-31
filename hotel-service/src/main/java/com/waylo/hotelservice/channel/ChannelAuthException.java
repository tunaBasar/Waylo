package com.waylo.hotelservice.channel;

/** 401/403 of the channel API. The message never contains the key. */
public class ChannelAuthException extends RuntimeException {

    private final String code;
    private final boolean forbidden;

    public ChannelAuthException(String code, String message) {
        this(code, message, false);
    }

    public ChannelAuthException(String code, String message, boolean forbidden) {
        super(message);
        this.code = code;
        this.forbidden = forbidden;
    }

    public String getCode() { return code; }
    public boolean isForbidden() { return forbidden; }
}
