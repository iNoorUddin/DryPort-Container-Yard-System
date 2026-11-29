from datetime import date

import pytest

from app.dsa.models import Container, Location, compute_leaving_date
from app.dsa.yard import Yard


# ---------- Container and leaving date ----------
def test_container_rejects_bad_size():
    with pytest.raises(ValueError):
        Container("TEST0000001", 30, "general", 1000, date(2026, 11, 10))


def test_container_rejects_bad_cargo_type():
    with pytest.raises(ValueError):
        Container("TEST0000001", 40, "food", 1000, date(2026, 11, 10))


def test_container_rejects_zero_weight():
    with pytest.raises(ValueError):
        Container("TEST0000001", 40, "general", 0, date(2026, 11, 10))


def test_leaving_date_priority():
    gate_in = date(2026, 11, 5)
    appt, pickup = date(2026, 11, 9), date(2026, 11, 12)
    assert compute_leaving_date(gate_in, 3, appt, pickup) == appt      # appointment wins
    assert compute_leaving_date(gate_in, 3, None, pickup) == pickup    # then expected pickup
    assert compute_leaving_date(gate_in, 3) == date(2026, 11, 8)       # gate-in + free days


# ---------- YardStack ----------
def test_push_assigns_tiers_from_ground_up(make_stack, make_container):
    s = make_stack()
    c1, c2 = make_container(), make_container()
    assert s.push(c1) == Location(1, 1)
    assert s.push(c2) == Location(1, 2)
    assert s.top() is c2 and s.height() == 2


def test_full_stack_rejects(make_stack, make_container):
    s = make_stack()                      # default max height 4
    for _ in range(4):
        s.push(make_container())
    extra = make_container()
    assert s.is_full()
    assert s.can_accept(extra) is False
    with pytest.raises(ValueError):
        s.push(extra)


def test_wrong_zone_rejected(make_stack, make_container):
    s = make_stack(zone="general")
    assert s.can_accept(make_container(cargo="hazardous")) is False


def test_wrong_size_rejected(make_stack, make_container):
    s = make_stack(size=20)
    assert s.can_accept(make_container(size=40)) is False


def test_heavier_than_container_below_rejected(make_stack, make_container):
    s = make_stack()
    s.push(make_container(weight=10000))
    assert s.can_accept(make_container(weight=10001)) is False   # YRD-8
    assert s.can_accept(make_container(weight=10000)) is True    # equal is allowed


def test_pop_returns_top_then_next(make_stack, make_container):
    s = make_stack()
    c1, c2 = make_container(), make_container()
    s.push(c1)
    s.push(c2)
    assert s.pop() is c2
    assert s.top() is c1


def test_pop_empty_raises(make_stack):
    with pytest.raises(IndexError):
        make_stack().pop()


def test_containers_above(make_stack, make_container):
    s = make_stack()
    c1, c2, c3 = make_container(), make_container(), make_container()
    for c in (c1, c2, c3):
        s.push(c)
    assert s.containers_above(c1.container_no) == 2
    assert s.containers_above(c2.container_no) == 1
    assert s.containers_above(c3.container_no) == 0


def test_containers_above_unknown_raises(make_stack):
    with pytest.raises(KeyError):
        make_stack().containers_above("NOPE0000000")


# ---------- Yard ----------
def test_duplicate_stack_id_rejected(make_stack):
    y = Yard([make_stack(stack_id=1)])
    with pytest.raises(ValueError):
        y.add_stack(make_stack(stack_id=1))


def test_same_container_cannot_be_placed_twice(make_stack, make_container):
    y = Yard([make_stack(1), make_stack(2)])
    c = make_container()
    y.place(c, 1)
    with pytest.raises(ValueError):           # GIN-2
        y.place(c, 2)


def test_yard_extra_moves_across_stacks(make_stack, make_container):
    y = Yard([make_stack(1), make_stack(2)])
    a, b, c = make_container(), make_container(), make_container()
    y.place(a, 1)
    y.place(b, 1)       # b is on top of a
    y.place(c, 2)
    assert y.extra_moves(a.container_no) == 1
    assert y.extra_moves(b.container_no) == 0
    assert y.extra_moves(c.container_no) == 0


def test_yard_extra_moves_unknown_raises(make_stack):
    with pytest.raises(KeyError):
        Yard([make_stack()]).extra_moves("NOPE0000000")