"""One yard column as a stack (YRD-2, YRD-3, YRD-5 to YRD-8)."""
from __future__ import annotations

from dataclasses import dataclass, field

from .models import (CONTAINER_SIZES, DEFAULT_MAX_STACK_HEIGHT, ZONE_TYPES,
                     Container, Location)


@dataclass
class YardStack:
    stack_id: int                      # = yard_stacks.stack_id
    zone_type: str                     # zone this stack belongs to
    size_ft: int                       # one size per stack (YRD-3)
    max_height: int = DEFAULT_MAX_STACK_HEIGHT
    # A Python list used as a stack: index 0 = tier 1 (ground), last item = top.
    containers: list[Container] = field(default_factory=list)

    def __post_init__(self):
        if self.zone_type not in ZONE_TYPES:
            raise ValueError(f"zone_type must be one of {ZONE_TYPES}")
        if self.size_ft not in CONTAINER_SIZES:
            raise ValueError(f"size_ft must be one of {CONTAINER_SIZES}")
        if self.max_height <= 0:
            raise ValueError("max_height must be above zero")

    # --- simple questions, all O(1) ---
    def height(self) -> int:
        return len(self.containers)                      # O(1)

    def is_empty(self) -> bool:
        return not self.containers                       # O(1)

    def is_full(self) -> bool:
        return len(self.containers) >= self.max_height   # O(1)

    def top(self) -> Container | None:
        return self.containers[-1] if self.containers else None   # O(1)

    # --- rules check ---
    def can_accept(self, container: Container) -> bool:
        """True if the container may go on top of this stack. O(1).
        Rules: height YRD-3, size YRD-3, zone YRD-7, weight YRD-8."""
        if self.is_full():
            return False
        if container.cargo_type != self.zone_type:       # YRD-7
            return False
        if container.size_ft != self.size_ft:            # YRD-3
            return False
        top = self.top()
        if top is not None and container.weight_kg > top.weight_kg:   # YRD-8
            return False
        return True

    # --- stack operations ---
    def push(self, container: Container) -> Location:
        """Put a container on top (YRD-5: always the next free tier). O(1)."""
        if not self.can_accept(container):
            raise ValueError(f"stack {self.stack_id} cannot accept {container.container_no}")
        self.containers.append(container)
        return Location(self.stack_id, len(self.containers))

    def pop(self) -> Container:
        """Take the top container out (YRD-6: only the top can move). O(1)."""
        if not self.containers:
            raise IndexError("pop from empty stack")
        return self.containers.pop()

    def containers_above(self, container_no: str) -> int:
        """Extra moves needed to take this container out. O(h), h <= max_height (small)."""
        for index, c in enumerate(self.containers):
            if c.container_no == container_no:
                return len(self.containers) - index - 1
        raise KeyError(container_no)