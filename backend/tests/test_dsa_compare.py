import random
from datetime import date

from app.dsa.compare_placement import (Arrival, build_demo_yard, compare, first_fit_strategy,
                                       generate_arrivals, simulate, smart_strategy)
from app.dsa.models import MAX_WEIGHT_KG, Container
from app.dsa.stack import YardStack
from app.dsa.yard import Yard


def c(no, weight, leave_day):
    return Container(no, 40, "general", weight, date(2026, 11, leave_day))


def scenario():
    """Three 40 ft containers arrive on 1 Nov. Weights go down, so first-fit stacks them
    all in one pile and the middle one (leaves 3 Nov) gets buried."""
    d0 = date(2026, 11, 1)
    return [Arrival(c("TEST0000001", 20000, 9), d0),
            Arrival(c("TEST0000002", 15000, 3), d0),
            Arrival(c("TEST0000003", 10000, 8), d0)]


def two_stack_yard():
    return Yard([YardStack(1, "general", 40), YardStack(2, "general", 40)])


def test_smart_needs_no_extra_moves_in_scenario():
    result = simulate(two_stack_yard(), scenario(), smart_strategy)
    assert result.extra_moves == 0 and result.rejected == 0


def test_first_fit_needs_one_extra_move_in_scenario():
    result = simulate(two_stack_yard(), scenario(), first_fit_strategy)
    assert result.extra_moves == 1


def test_single_stack_digging_puts_blocker_back():
    yard = Yard([YardStack(1, "general", 40)])
    result = simulate(yard, scenario(), smart_strategy)
    assert result.extra_moves == 1 and result.rejected == 0
    assert yard.index == {}                           # all released at the end


def test_relocation_falls_back_to_original_stack_when_strategy_gives_none():
    calls = {"n": 0}

    def strategy(yard, container):
        calls["n"] += 1
        return first_fit_strategy(yard, container) if calls["n"] <= 3 else None

    yard = Yard([YardStack(1, "general", 40)])
    result = simulate(yard, scenario(), strategy)
    assert result.extra_moves == 1
    assert yard.index == {}


def test_empty_arrivals():
    assert simulate(build_demo_yard(), [], smart_strategy).placed == 0


def test_generated_data_is_valid():
    arrivals = generate_arrivals(random.Random(7), days=5, per_day=4)
    assert len(arrivals) == 20
    for a in arrivals:
        assert a.container.leaving_date > a.arrival_date
        assert a.container.weight_kg <= MAX_WEIGHT_KG[a.container.size_ft]
    assert len({a.container.container_no for a in arrivals}) == 20


def test_simulation_ends_with_empty_yard():
    arrivals = generate_arrivals(random.Random(1), days=10, per_day=4)
    yard = build_demo_yard()
    result = simulate(yard, arrivals, smart_strategy)
    assert result.placed + result.rejected == len(arrivals)
    assert all(s.is_empty() for s in yard.stacks.values())
    assert yard.index == {}


def test_same_seed_gives_same_result():
    assert compare(3) == compare(3)


def test_smart_beats_random_in_total():
    smart_total = random_total = 0
    for seed in range(1, 11):
        smart, rand = compare(seed)
        smart_total += smart.extra_moves
        random_total += rand.extra_moves
    assert smart_total < random_total