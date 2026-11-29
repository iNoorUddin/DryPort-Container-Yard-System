"""Trucks waiting at the gate: first come, first served (GIN-5)."""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass


@dataclass(frozen=True)
class Truck:
    truck_number: str
    driver_name: str


class GateQueue:
    def __init__(self):
        self._queue: deque[Truck] = deque()      # right end = newest, left end = next to serve
        self._waiting: set[str] = set()          # truck numbers in the queue, for O(1) duplicate check

    def __len__(self) -> int:
        return len(self._queue)                  # O(1)

    def arrive(self, truck: Truck) -> None:
        """Truck joins the end of the line. O(1)."""
        if truck.truck_number in self._waiting:
            raise ValueError(f"truck {truck.truck_number} is already waiting")
        self._queue.append(truck)
        self._waiting.add(truck.truck_number)

    def peek(self) -> Truck | None:
        """Who is next, without removing. O(1)."""
        return self._queue[0] if self._queue else None

    def next_truck(self) -> Truck | None:
        """Serve the truck at the front, or None if nobody waits. O(1)."""
        if not self._queue:
            return None
        truck = self._queue.popleft()
        self._waiting.discard(truck.truck_number)
        return truck

    def position_of(self, truck_number: str) -> int | None:
        """1 = next to be served, None if not waiting. O(n)."""
        for position, truck in enumerate(self._queue, start=1):
            if truck.truck_number == truck_number:
                return position
        return None

    def leave(self, truck_number: str) -> Truck:
        """A truck gives up waiting. O(n)."""
        for truck in self._queue:
            if truck.truck_number == truck_number:
                self._queue.remove(truck)
                self._waiting.discard(truck_number)
                return truck
        raise KeyError(truck_number)