package com.waylo.busservice.repository;

import com.waylo.busservice.domain.AgentProfile;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AgentProfileRepository extends JpaRepository<AgentProfile, Short> { }
