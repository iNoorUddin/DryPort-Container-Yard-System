"""Random placement vs smart placement on the same random data.
Run from the backend folder:  python -m app.dsa.compare_placement

Each day: containers whose leaving date is today are released first (digging out
blockers costs extra moves), then new containers arrive and are placed."""
from __future__ import annotations

import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Callable

from .models import CONTAINER_SIZES, MAX_WEIGHT_KG, ZONE_TYPES, Container, Location
from .placement import suggest_location, valid_stacks
from .stack import YardStack
from .yard import Yard

Strategy = Callable[[Yard, Container], "Location | None"]
BASE_DATE = date(2026, 11, 1)

# (zone_type, size_ft, number of stacks): like the real yard layout, a bit bigger
STACK_PLAN = [("general", 40, 10), ("general", 20, 6),
              ("hazardous", 20, 2), ("hazardous", 40, 2),
              ("refrigerated", 20, 2), ("refrigerated", 40, 2)]


@dataclass(frozen=True)
class Arrival:
    container: Container
    arrival_date: date


@dataclass(frozen=True)
class SimResult:
    extra_moves: int
    placed: int
    rejected: int        # containers that found no valid stack


# ---------- strategies ----------
def smart_strategy(yard: Yard, container: Container) -> Location | None:
    return suggest_location(yard, container)            # our greedy rule (PLC-2 to PLC-4)


def make_random_strategy(rng: random.Random) -> Strategy:
    """Any valid stack, chosen at random. Same yard rules, no leaving-date logic."""
    def _random(yard: Yard, container: Container) -> Location | None:
        candidates = valid_stacks(yard, container)
        if not candidates:
            return None
        stack = rng.choice(candidates)
        return Location(stack.stack_id, stack.height() + 1)
    return _random


def first_fit_strategy(yard: Yard, container: Container) -> Location | None:
    """First valid stack. Simple and predictable, used in tests."""
    for stack in yard.stacks.values():
        if stack.can_accept(container):
            return Location(stack.stack_id, stack.height() + 1)
    return None


# ---------- data ----------
def build_demo_yard() -> Yard:
    stacks, next_id = [], 1
    for zone, size, count in STACK_PLAN:
        for _ in range(count):
            stacks.append(YardStack(next_id, zone, size))
            next_id += 1
    return Yard(stacks)


def generate_arrivals(rng: random.Random, days: int = 30, per_day: int = 6) -> list[Arrival]:
    arrivals, n = [], 0
    for d in range(days):
        arrival_date = BASE_DATE + timedelta(days=d)
        for _ in range(per_day):
            n += 1
            size = rng.choice(CONTAINER_SIZES)
            cargo = rng.choices(ZONE_TYPES, weights=[80, 10, 10])[0]
            weight = rng.randint(8000, MAX_WEIGHT_KG[size])
            leaving = arrival_date + timedelta(days=rng.randint(1, 10))
            container = Container(f"SIMU{n:07d}", size, cargo, weight, leaving)
            arrivals.append(Arrival(container, arrival_date))
    return arrivals


# ---------- simulation ----------
def _release_with_digging(yard: Yard, container: Container, strategy: Strategy) -> int:
    """Release a container. Containers above it are lifted off, then put back by the
    strategy. Returns the number of extra moves (= blockers)."""
    stack_id = yard.locate(container.container_no).stack_id
    blockers = yard.blockers(container.container_no)       # top first
    for _ in blockers:
        yard.remove_top(stack_id)
    yard.release(container.container_no)
    for b in reversed(blockers):                           # bottom first keeps weight order (YRD-8)
        new_loc = strategy(yard, b)
        # Fallback: the original stack always has room and accepts them (MOV-5)
        yard.place(b, new_loc.stack_id if new_loc else stack_id)
    return len(blockers)


def simulate(yard: Yard, arrivals: list[Arrival], strategy: Strategy) -> SimResult:
    if not arrivals:
        return SimResult(0, 0, 0)
    by_day: dict[date, list[Container]] = defaultdict(list)
    for a in arrivals:
        by_day[a.arrival_date].append(a.container)
    day = min(by_day)
    last_day = max(a.container.leaving_date for a in arrivals)

    in_yard: dict[str, Container] = {}
    extra = placed = rejected = 0
    while day <= last_day:
        due = sorted((c for c in in_yard.values() if c.leaving_date == day),
                     key=lambda c: c.container_no)          # same order for every strategy
        for c in due:
            extra += _release_with_digging(yard, c, strategy)
            del in_yard[c.container_no]
        for c in by_day.get(day, []):
            loc = strategy(yard, c)
            if loc is None:
                rejected += 1
            else:
                yard.place(c, loc.stack_id)
                in_yard[c.container_no] = c
                placed += 1
        day += timedelta(days=1)
    return SimResult(extra, placed, rejected)


def compare(seed: int, days: int = 30, per_day: int = 6) -> tuple[SimResult, SimResult]:
    """Returns (smart, random) results on the SAME arrivals."""
    arrivals = generate_arrivals(random.Random(seed), days, per_day)
    smart = simulate(build_demo_yard(), arrivals, smart_strategy)
    rand = simulate(build_demo_yard(), arrivals, make_random_strategy(random.Random(seed + 1000)))
    return smart, rand


def main(seeds=range(1, 11)) -> None:
    print(f"{'seed':>4} {'random':>8} {'smart':>8} {'saved':>8}   rejected (random/smart)")
    total_random = total_smart = 0
    for seed in seeds:
        smart, rand = compare(seed)
        total_random += rand.extra_moves
        total_smart += smart.extra_moves
        print(f"{seed:>4} {rand.extra_moves:>8} {smart.extra_moves:>8} "
              f"{rand.extra_moves - smart.extra_moves:>8}   {rand.rejected}/{smart.rejected}")
    saved = total_random - total_smart
    percent = 100 * saved / total_random if total_random else 0.0
    print("-" * 52)
    print(f"TOTAL extra moves  random: {total_random}   smart: {total_smart}   "
          f"saved: {saved} ({percent:.1f}%)")


if __name__ == "__main__":
    main()