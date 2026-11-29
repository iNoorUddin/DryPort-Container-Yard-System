import pytest

from app.dsa.gate_queue import GateQueue, Truck


def truck(n):
    return Truck(f"KHI-{n:04d}", f"Driver {n}")


def test_first_come_first_served():              # GIN-5
    q = GateQueue()
    for n in (1, 2, 3):
        q.arrive(truck(n))
    assert [q.next_truck().truck_number for _ in range(3)] == ["KHI-0001", "KHI-0002", "KHI-0003"]


def test_empty_queue_returns_none():
    q = GateQueue()
    assert q.next_truck() is None
    assert q.peek() is None
    assert len(q) == 0


def test_peek_does_not_remove():
    q = GateQueue()
    q.arrive(truck(1))
    assert q.peek() == truck(1)
    assert len(q) == 1


def test_same_truck_cannot_wait_twice():
    q = GateQueue()
    q.arrive(truck(1))
    with pytest.raises(ValueError):
        q.arrive(truck(1))


def test_truck_can_rejoin_after_being_served():
    q = GateQueue()
    q.arrive(truck(1))
    q.next_truck()
    q.arrive(truck(1))
    assert len(q) == 1


def test_position_of():
    q = GateQueue()
    for n in (1, 2, 3):
        q.arrive(truck(n))
    assert q.position_of("KHI-0001") == 1
    assert q.position_of("KHI-0003") == 3
    assert q.position_of("KHI-9999") is None


def test_leave_removes_from_middle_and_keeps_order():
    q = GateQueue()
    for n in (1, 2, 3):
        q.arrive(truck(n))
    assert q.leave("KHI-0002") == truck(2)
    assert len(q) == 2
    assert [q.next_truck().truck_number for _ in range(2)] == ["KHI-0001", "KHI-0003"]


def test_leave_unknown_raises():
    with pytest.raises(KeyError):
        GateQueue().leave("KHI-9999")