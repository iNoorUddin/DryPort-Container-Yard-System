"""Plain data types for the DSA module. No database code here.
Names follow schema.sql (zone types, sizes) and the Rules List."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

ZONE_TYPES = ("general", "hazardous", "refrigerated")   # YRD-1; also used as cargo_type (CNT-3)
CONTAINER_SIZES = (20, 40)                              # CNT-2
MAX_WEIGHT_KG = {20: 28000, 40: 30000}                  # CNT-4 (assumed values from settings)
DEFAULT_MAX_STACK_HEIGHT = 4                            # YRD-3 (assumed)


@dataclass(frozen=True)
class Location:
    """A spot in the yard. The backend maps (stack_id, tier_no) to
    yard_locations.location_id, because that pair is UNIQUE in the table."""
    stack_id: int
    tier_no: int          # 1 = ground tier


@dataclass(frozen=True)   # frozen = cannot be changed after creation
class Container:
    container_no: str
    size_ft: int
    cargo_type: str       # general / hazardous / refrigerated
    weight_kg: float
    leaving_date: date    # see compute_leaving_date (PLC-1)

    def __post_init__(self):
        if self.size_ft not in CONTAINER_SIZES:
            raise ValueError(f"size_ft must be one of {CONTAINER_SIZES}")
        if self.cargo_type not in ZONE_TYPES:
            raise ValueError(f"cargo_type must be one of {ZONE_TYPES}")
        if self.weight_kg <= 0:
            raise ValueError("weight_kg must be above zero")      # CNT-4


def compute_leaving_date(gate_in_date: date, free_days: int,
                         appointment_date: date | None = None,
                         expected_pickup_date: date | None = None) -> date:
    """PLC-1: appointment date, else expected pickup date, else gate-in + free days."""
    if appointment_date is not None:
        return appointment_date
    if expected_pickup_date is not None:
        return expected_pickup_date
    return gate_in_date + timedelta(days=free_days)