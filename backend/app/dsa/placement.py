"""Greedy placement suggestion (PLC-1 to PLC-4)."""
from __future__ import annotations

from .models import MAX_WEIGHT_KG, Container, Location
from .stack import YardStack
from .yard import Yard


def check_weight_limit(container: Container, max_weights: dict | None = None) -> None:
    """CNT-4: loaded weight must not exceed the maximum for its size."""
    limits = max_weights or MAX_WEIGHT_KG
    if container.weight_kg > limits[container.size_ft]:
        raise ValueError(
            f"{container.container_no} is overweight: {container.weight_kg} kg "
            f"(max {limits[container.size_ft]} kg for {container.size_ft} ft)")


def valid_stacks(yard: Yard, container: Container) -> list[YardStack]:
    """PLC-2: keep only stacks that pass the yard rules. O(S)."""
    return [s for s in yard.stacks.values() if s.can_accept(container)]


def blocked_count(stack: YardStack, container: Container) -> int:
    """How many containers in this stack leave EARLIER than the new one
    (they would be blocked by it). O(h)."""
    return sum(1 for c in stack.containers if c.leaving_date < container.leaving_date)


def suggest_location(yard: Yard, container: Container,
                     max_weights: dict | None = None) -> Location | None:
    """Return the suggested Location, or None if no valid stack exists.
    Raises ValueError if the container is overweight for its size.
    Time: O(S * h) for S stacks of height h (h <= 4, so effectively O(S))."""
    check_weight_limit(container, max_weights)

    candidates = valid_stacks(yard, container)               # PLC-2
    if not candidates:
        return None

    # PLC-3: non-empty stacks whose top leaves the same day or later -> nobody blocked.
    no_block = [s for s in candidates
                if not s.is_empty() and s.top().leaving_date >= container.leaving_date]
    if no_block:
        # Best fit = top leaves closest after the new one. Tie: fewer containers.
        best = min(no_block, key=lambda s: (s.top().leaving_date - container.leaving_date,
                                            s.height(), s.stack_id))
    else:
        # PLC-4: fewest blocked containers (an empty stack blocks 0). Tie: fewer containers.
        best = min(candidates, key=lambda s: (blocked_count(s, container),
                                              s.height(), s.stack_id))
    return Location(best.stack_id, best.height() + 1)        # next free tier (YRD-5)