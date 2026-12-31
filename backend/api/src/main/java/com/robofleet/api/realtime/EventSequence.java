package com.robofleet.api.realtime;

import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Component;

/** 모든 세션이 공유하는 이벤트 순번 ({@code seq}). 이벤트를 보낼 때마다 1씩 늘어납니다. */
@Component
public class EventSequence {

    private final AtomicLong seq = new AtomicLong();

    public long current() {
        return seq.get();
    }

    public long next() {
        return seq.incrementAndGet();
    }
}
