package com.waylo.flightseatinventoryservice.supplier.fx;

/** Source of the TCMB daily rates XML (today.xml); an interface so the parser and rules are testable offline. */
public interface TcmbFeed {

    /** The raw XML bytes (decoded by the parser with the XML's own encoding); throws on any network or HTTP failure. */
    byte[] fetchTodayXml();
}
