package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.*;
import tools.jackson.databind.node.ObjectNode;

final class AiLearningFields {
    private AiLearningFields() {}
    static final Set<String> TYPES=Set.of("podcast","book","video","course","other");
    static ResponseStatusException bad() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }
    static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
    static String text(JsonNode node,int max) {
        if(!node.isString()) throw bad();
        String s=node.asString().strip();
        if(s.isBlank() || s.length()>max || s.chars().anyMatch(Character::isISOControl)) throw bad();
        return s;
    }
    static UUID id(JsonNode node,String name) {
        try {return UUID.fromString(text(node.path(name),36));}
        catch(IllegalArgumentException e){throw bad();}
    }
    static LocalDate day(JsonNode node,String name) {
        try {return LocalDate.parse(text(node.path(name),10));}
        catch(DateTimeException e){throw bad();}
    }
    static int number(JsonNode node,int min,int max) {
        if(!node.isIntegralNumber() || node.asLong()<min || node.asLong()>max) throw bad();
        return node.asInt();
    }
    static String choice(JsonNode node,Set<String> choices) {
        String value=text(node,32);
        if(!choices.contains(value)) throw bad();
        return value;
    }
    static int offset(JsonNode body) {
        return body.has("offset")?number(body.path("offset"),0,1000000):0;
    }
}
