from datetime import date

import pytest

from app.dsa.models import Container
from app.dsa.stack import YardStack


@pytest.fixture
def make_container():
    counter = {"n": 0}

    def _make(day=10, weight=10000, size=40, cargo="general", no=None):
        counter["n"] += 1
        return Container(container_no=no or f"TEST{counter['n']:07d}",
                         size_ft=size, cargo_type=cargo, weight_kg=weight,
                         leaving_date=date(2026, 11, day))
    return _make


@pytest.fixture
def make_stack():
    def _make(stack_id=1, zone="general", size=40, max_height=4):
        return YardStack(stack_id=stack_id, zone_type=zone, size_ft=size, max_height=max_height)
    return _make