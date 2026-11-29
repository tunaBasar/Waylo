package com.waylo.crmservice.event;

/** Placeholder for a record whose __TypeId__ this service does not map: listeners skip it. */
public record IgnoredEvent(String typeId) {
}
