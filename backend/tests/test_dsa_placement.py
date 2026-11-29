import pytest

from app.dsa.models import Location
from app.dsa.placement import blocked_count, suggest_location, valid_stacks
from app.dsa.yard import Yard


def test_best_fit_picks_top_that_leaves_closest_after(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    s1.push(make_container(day=20))
    s2.push(make_container(day=12))
    new = make_container(day=10, weight=8000)
    assert suggest_location(Yard([s1, s2]), new) == Location(2, 2)    # gap 2 days beats 10


def test_same_day_top_counts_as_not_blocking(make_stack, make_container):
    empty, s2 = make_stack(1), make_stack(2)
    s2.push(make_container(day=10))
    new = make_container(day=10)
    assert suggest_location(Yard([empty, s2]), new) == Location(2, 2)  # PLC-3 uses >=


def test_tie_prefers_fewer_containers(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    s1.push(make_container(day=15, weight=20000))
    s2.push(make_container(day=15, weight=20000))
    s2.push(make_container(day=15, weight=15000))
    new = make_container(day=10, weight=5000)
    assert suggest_location(Yard([s1, s2]), new) == Location(1, 2)


def test_no_good_stack_picks_fewest_blocked(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    s1.push(make_container(day=5, weight=20000))
    s1.push(make_container(day=6, weight=15000))      # new would block 2
    s2.push(make_container(day=8, weight=20000))      # new would block 1
    new = make_container(day=20, weight=10000)
    assert blocked_count(s1, new) == 2 and blocked_count(s2, new) == 1
    assert suggest_location(Yard([s1, s2]), new) == Location(2, 2)


def test_empty_stack_wins_when_others_would_be_blocked(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    s1.push(make_container(day=5))
    new = make_container(day=20)
    assert suggest_location(Yard([s1, s2]), new) == Location(2, 1)


def test_wrong_zone_gives_none(make_stack, make_container):
    y = Yard([make_stack(1, zone="general")])
    assert suggest_location(y, make_container(cargo="hazardous")) is None


def test_hazardous_goes_to_hazardous_stack(make_stack, make_container):
    y = Yard([make_stack(1, zone="general"), make_stack(2, zone="hazardous")])
    assert suggest_location(y, make_container(cargo="hazardous")) == Location(2, 1)


def test_wrong_size_gives_none(make_stack, make_container):
    y = Yard([make_stack(1, size=20)])
    assert suggest_location(y, make_container(size=40)) is None


def test_full_stack_skipped(make_stack, make_container):
    full, free = make_stack(1, max_height=2), make_stack(2)
    full.push(make_container(day=30))
    full.push(make_container(day=30))
    assert suggest_location(Yard([full, free]), make_container(day=10)) == Location(2, 1)


def test_all_stacks_full_gives_none(make_stack, make_container):
    s = make_stack(1, max_height=1)
    s.push(make_container())
    assert suggest_location(Yard([s]), make_container()) is None


def test_no_stacks_gives_none(make_container):
    assert suggest_location(Yard(), make_container()) is None


def test_overweight_for_size_raises(make_stack, make_container):
    y = Yard([make_stack(1, size=40), make_stack(2, size=20)])
    with pytest.raises(ValueError):
        suggest_location(y, make_container(size=40, weight=30001))
    with pytest.raises(ValueError):
        suggest_location(y, make_container(size=20, weight=28001))


def test_weight_exactly_at_limit_is_ok(make_stack, make_container):
    y = Yard([make_stack(1, size=40)])
    assert suggest_location(y, make_container(size=40, weight=30000)) == Location(1, 1)


def test_heavier_than_top_skips_that_stack(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    s1.push(make_container(day=20, weight=10000))     # better fit, but too light a base
    s2.push(make_container(day=30, weight=20000))
    new = make_container(day=10, weight=15000)
    assert [s.stack_id for s in valid_stacks(Yard([s1, s2]), new)] == [2]
    assert suggest_location(Yard([s1, s2]), new) == Location(2, 2)


def test_suggest_then_place_then_extra_moves(make_stack, make_container):
    y = Yard([make_stack(1)])
    a, b = make_container(day=20), make_container(day=10)
    y.place(a, suggest_location(y, a).stack_id)
    loc = suggest_location(y, b)
    y.place(b, loc.stack_id)
    assert loc == Location(1, 2)
    assert y.extra_moves(a.container_no) == 1        # b sits on a
    assert y.extra_moves(b.container_no) == 0