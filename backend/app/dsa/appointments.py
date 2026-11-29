"""Pickup appointments in a heap (priority queue), earliest slot first (APT-9)."""
from __future__ import annotations

import heapq
import itertools
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Appointment:
    appointment_id: int      # = appointments.appointment_id
    container_no: str
    slot_start: datetime     # date + start_time of the time slot
    truck_number: str


class AppointmentHeap:
    """Heap entries are tuples (slot_start, order, appointment_id).
    Python compares tuples left to right: earliest time first, and for the same
    time the one booked first (order). Appointment objects are never compared."""

    def __init__(self):
        self._heap: list[tuple[datetime, int, int]] = []
        self._entries: dict[int, tuple[int, Appointment]] = {}   # id -> (order, appointment)
        self._containers: set[str] = set()                       # one active appointment per container
        self._order = itertools.count()

    def __len__(self) -> int:
        return len(self._entries)                                # O(1)

    def push(self, appt: Appointment) -> None:
        """Add an appointment. O(log n)."""
        if appt.appointment_id in self._entries:
            raise ValueError(f"appointment {appt.appointment_id} already exists")
        if appt.container_no in self._containers:                # APT-4
            raise ValueError(f"{appt.container_no} already has an active appointment")
        order = next(self._order)
        heapq.heappush(self._heap, (appt.slot_start, order, appt.appointment_id))
        self._entries[appt.appointment_id] = (order, appt)
        self._containers.add(appt.container_no)

    def _discard_cancelled(self) -> None:
        """Lazy deletion: drop cancelled entries sitting on top. Amortized O(log n)."""
        while self._heap:
            _, order, appt_id = self._heap[0]
            entry = self._entries.get(appt_id)
            if entry is not None and entry[0] == order:
                return
            heapq.heappop(self._heap)

    def peek(self) -> Appointment | None:
        """Next appointment without removing it. O(1) normally."""
        self._discard_cancelled()
        return self._entries[self._heap[0][2]][1] if self._heap else None

    def pop_next(self) -> Appointment | None:
        """Remove and return the earliest appointment, or None if empty. O(log n)."""
        self._discard_cancelled()
        if not self._heap:
            return None
        _, _, appt_id = heapq.heappop(self._heap)
        _, appt = self._entries.pop(appt_id)
        self._containers.discard(appt.container_no)
        return appt

    def cancel(self, appointment_id: int) -> Appointment:
        """Cancel (APT-7). O(1): the heap entry is skipped later (lazy deletion).
        To move an appointment: cancel it, then push the new one."""
        _, appt = self._entries.pop(appointment_id)              # KeyError if unknown
        self._containers.discard(appt.container_no)
        return appt

    def pop_due(self, now: datetime) -> list[Appointment]:
        """All appointments with slot_start <= now, in time order. O(k log n)."""
        due = []
        while True:
            nxt = self.peek()
            if nxt is None or nxt.slot_start > now:
                return due
            due.append(self.pop_next())