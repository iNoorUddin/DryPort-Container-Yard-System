"""The yard = a collection of stacks + a hash map (dict) container_no -> Location.
Always change the yard through these methods (place, remove_top, release),
never by pushing to a stack directly, or the index becomes out of date."""
from __future__ import annotations

from .models import Container, Location
from .stack import YardStack


class Yard:
    def __init__(self, stacks=()):
        self.stacks: dict[int, YardStack] = {}      # stack_id -> YardStack
        self.index: dict[str, Location] = {}        # container_no -> Location (PLC-6)
        for s in stacks:
            self.add_stack(s)

    def add_stack(self, stack: YardStack) -> None:
        """Add a stack and index containers already in it. O(h)."""
        if stack.stack_id in self.stacks:
            raise ValueError(f"duplicate stack_id {stack.stack_id}")
        new_entries: dict[str, Location] = {}
        for tier, c in enumerate(stack.containers, start=1):
            if c.container_no in self.index or c.container_no in new_entries:
                raise ValueError(f"{c.container_no} is already in the yard")   # CNT-5
            new_entries[c.container_no] = Location(stack.stack_id, tier)
        self.stacks[stack.stack_id] = stack
        self.index.update(new_entries)

    # --- hash map lookups, all O(1) on average ---
    def locate(self, container_no: str) -> Location | None:
        return self.index.get(container_no)                        # O(1)

    def find_stack_of(self, container_no: str) -> YardStack | None:
        loc = self.index.get(container_no)                         # O(1)
        return self.stacks[loc.stack_id] if loc else None

    def extra_moves(self, container_no: str) -> int:
        """Containers above this one (RPT-6, PLC-7). O(1):
        stack height minus the container's tier."""
        loc = self.index.get(container_no)
        if loc is None:
            raise KeyError(container_no)
        return self.stacks[loc.stack_id].height() - loc.tier_no

    def blockers(self, container_no: str) -> list[Container]:
        """The containers above it, top first (PLC-7). O(h)."""
        loc = self.index.get(container_no)
        if loc is None:
            raise KeyError(container_no)
        above = self.stacks[loc.stack_id].containers[loc.tier_no:]
        return above[::-1]

    # --- changes ---
    def place(self, container: Container, stack_id: int) -> Location:
        """Put a container on top of a chosen stack. O(1)."""
        if container.container_no in self.index:                   # GIN-2 / CNT-5
            raise ValueError(f"{container.container_no} is already in the yard")
        loc = self.stacks[stack_id].push(container)
        self.index[container.container_no] = loc
        return loc

    def remove_top(self, stack_id: int) -> Container:
        """Take the top container off a stack (used to move blockers). O(1)."""
        container = self.stacks[stack_id].pop()
        del self.index[container.container_no]
        return container

    def release(self, container_no: str) -> Container:
        """Gate-out. Only a top container can leave directly (YRD-6). O(1)."""
        loc = self.index.get(container_no)
        if loc is None:
            raise KeyError(container_no)
        if self.extra_moves(container_no) > 0:
            raise ValueError(f"{container_no} is buried: relocate the containers above it first")
        return self.remove_top(loc.stack_id)