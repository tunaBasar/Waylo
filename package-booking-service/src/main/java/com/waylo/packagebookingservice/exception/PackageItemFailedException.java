package com.waylo.packagebookingservice.exception;

/** A package order failed at one item. The cause keeps its own HTTP mapping, the handler adds the item index. */
public class PackageItemFailedException extends RuntimeException {

    private final int itemIndex;
    /** Optional part of the item that failed, e.g. "passenger 2"; null for the whole item. */
    private final String part;

    public PackageItemFailedException(int itemIndex, RuntimeException cause) {
        this(itemIndex, null, cause);
    }

    public PackageItemFailedException(int itemIndex, String part, RuntimeException cause) {
        super(part == null ? cause.getMessage() : part + ": " + cause.getMessage(), cause);
        this.itemIndex = itemIndex;
        this.part = part;
    }

    public int getItemIndex() { return itemIndex; }

    public String getPart() { return part; }
}
