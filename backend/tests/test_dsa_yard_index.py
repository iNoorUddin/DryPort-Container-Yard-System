import pytest

from app.dsa.models import Location
from app.dsa.yard import Yard


def test_locate_after_place(make_stack, make_container):
    y = Yard([make_stack(1)])
    c = make_container()
    loc = y.place(c, 1)
    assert y.locate(c.container_no) == loc == Location(1, 1)


def test_locate_unknown_returns_none(make_stack):
    assert Yard([make_stack(1)]).locate("NOPE0000000") is None


def test_preloaded_stack_is_indexed(make_stack, make_container):
    s = make_stack(1)
    a, b = make_container(), make_container()
    s.push(a)
    s.push(b)
    y = Yard([s])
    assert y.locate(a.container_no) == Location(1, 1)
    assert y.locate(b.container_no) == Location(1, 2)


def test_same_container_in_two_stacks_rejected(make_stack, make_container):
    s1, s2 = make_stack(1), make_stack(2)
    c = make_container()
    s1.push(c)
    s2.push(c)
    with pytest.raises(ValueError):
        Yard([s1, s2])


def test_remove_top_updates_index(make_stack, make_container):
    y = Yard([make_stack(1)])
    a, b = make_container(), make_container()
    y.place(a, 1)
    y.place(b, 1)
    assert y.remove_top(1) is b
    assert y.locate(b.container_no) is None
    assert y.locate(a.container_no) == Location(1, 1)


def test_remove_top_empty_stack_raises(make_stack):
    with pytest.raises(IndexError):
        Yard([make_stack(1)]).remove_top(1)


def test_remove_top_unknown_stack_raises(make_stack):
    with pytest.raises(KeyError):
        Yard([make_stack(1)]).remove_top(99)


def test_extra_moves_matches_stack_count(make_stack, make_container):
    y = Yard([make_stack(1)])
    cs = [make_container() for _ in range(4)]
    for c in cs:
        y.place(c, 1)
    stack = y.stacks[1]
    for c in cs:
        assert y.extra_moves(c.container_no) == stack.containers_above(c.container_no)
    assert y.extra_moves(cs[0].container_no) == 3


def test_blockers_are_listed_top_first(make_stack, make_container):
    y = Yard([make_stack(1)])
    a, b, c = make_container(), make_container(), make_container()
    for x in (a, b, c):
        y.place(x, 1)
    assert y.blockers(a.container_no) == [c, b]
    assert y.blockers(c.container_no) == []


def test_blockers_unknown_raises(make_stack):
    with pytest.raises(KeyError):
        Yard([make_stack(1)]).blockers("NOPE0000000")


def test_release_top_container(make_stack, make_container):
    y = Yard([make_stack(1)])
    c = make_container()
    y.place(c, 1)
    assert y.release(c.container_no) is c
    assert y.locate(c.container_no) is None
    assert y.stacks[1].is_empty()


def test_release_buried_container_rejected(make_stack, make_container):
    y = Yard([make_stack(1)])
    a, b = make_container(), make_container()
    y.place(a, 1)
    y.place(b, 1)
    with pytest.raises(ValueError):                 # YRD-6
        y.release(a.container_no)
    assert y.locate(a.container_no) == Location(1, 1)   # nothing changed
    assert y.stacks[1].height() == 2


def test_release_unknown_raises(make_stack):
    with pytest.raises(KeyError):
        Yard([make_stack(1)]).release("NOPE0000000")


def test_container_can_return_after_release(make_stack, make_container):
    y = Yard([make_stack(1)])
    c = make_container()
    y.place(c, 1)
    y.release(c.container_no)
    assert y.place(c, 1) == Location(1, 1)          # new stay (CNT-5)