from datetime import datetime

import pytest

from app.dsa.appointments import Appointment, AppointmentHeap


def appt(appt_id, container="TEST0000001", hour=10, day=20):
    return Appointment(appt_id, container, datetime(2026, 11, day, hour, 0), f"KHI-{appt_id:04d}")


def test_empty_heap():
    h = AppointmentHeap()
    assert len(h) == 0
    assert h.peek() is None
    assert h.pop_next() is None


def test_earliest_first(make_container):
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001", hour=12))
    h.push(appt(2, "TEST0000002", hour=9))
    h.push(appt(3, "TEST0000003", hour=10, day=19))   # earlier day wins
    assert [h.pop_next().appointment_id for _ in range(3)] == [3, 2, 1]


def test_same_time_first_booked_first():
    h = AppointmentHeap()
    h.push(appt(5, "TEST0000001", hour=10))
    h.push(appt(2, "TEST0000002", hour=10))
    assert h.pop_next().appointment_id == 5           # booked first, not lowest id


def test_peek_does_not_remove():
    h = AppointmentHeap()
    h.push(appt(1))
    assert h.peek().appointment_id == 1
    assert len(h) == 1


def test_duplicate_id_rejected():
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001"))
    with pytest.raises(ValueError):
        h.push(appt(1, "TEST0000002"))


def test_second_active_appointment_for_container_rejected():   # APT-4
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001"))
    with pytest.raises(ValueError):
        h.push(appt(2, "TEST0000001", hour=11))


def test_cancel_removes_appointment():
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001", hour=9))
    h.push(appt(2, "TEST0000002", hour=10))
    h.push(appt(3, "TEST0000003", hour=11))
    h.cancel(1)
    assert len(h) == 2
    assert h.peek().appointment_id == 2               # cancelled top is skipped
    assert [h.pop_next().appointment_id for _ in range(2)] == [2, 3]
    assert h.pop_next() is None


def test_cancel_unknown_raises():
    with pytest.raises(KeyError):
        AppointmentHeap().cancel(99)


def test_move_appointment_cancel_then_push_same_container():   # APT-7
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001", hour=10))
    h.cancel(1)
    h.push(appt(4, "TEST0000001", hour=8))
    assert h.pop_next().appointment_id == 4
    assert h.pop_next() is None


def test_reusing_a_cancelled_id_ignores_the_old_entry():
    h = AppointmentHeap()
    h.push(appt(1, "TEST0000001", hour=10))
    h.push(appt(2, "TEST0000002", hour=11))
    h.cancel(1)
    h.push(appt(1, "TEST0000001", hour=12))           # same id, new time
    assert [h.pop_next().appointment_id for _ in range(2)] == [2, 1]
    assert h.pop_next() is None


def test_pop_due_returns_only_started_slots_in_order():
    h = AppointmentHeap()
    h.push(appt(3, "TEST0000003", hour=11))
    h.push(appt(1, "TEST0000001", hour=9))
    h.push(appt(2, "TEST0000002", hour=10))
    due = h.pop_due(datetime(2026, 11, 20, 10, 0))
    assert [a.appointment_id for a in due] == [1, 2]
    assert len(h) == 1


def test_pop_due_nothing_due():
    h = AppointmentHeap()
    h.push(appt(1, hour=15))
    assert h.pop_due(datetime(2026, 11, 20, 8, 0)) == []
    assert len(h) == 1