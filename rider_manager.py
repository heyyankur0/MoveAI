
import math
import random
import uuid
from datetime import datetime

from simulation import drivers, get_city_state, ZONES as ZONE_DATA
from mobility_agents import surge_detection_agent

ZONES = [zone["name"] for zone in ZONE_DATA]

ZONE_COORDS = {zone["name"]: zone for zone in ZONE_DATA}

# Ride types shown to the rider (prices in INR)
RIDE_TYPES = [
    {
        "id": "go",
        "name": "MoveGo",
        "description": "Affordable everyday rides",
        "seats": 4,
        "base": 25,
        "per_km": 11,
        "per_min": 1.2,
        "min_fare": 55,
        "extra_eta": 0
    },
    {
        "id": "premier",
        "name": "Premier",
        "description": "Top-rated drivers, extra comfort",
        "seats": 4,
        "base": 45,
        "per_km": 17,
        "per_min": 1.8,
        "min_fare": 90,
        "extra_eta": 1
    },
    {
        "id": "xl",
        "name": "MoveXL",
        "description": "Extra space for groups",
        "seats": 6,
        "base": 40,
        "per_km": 15,
        "per_min": 1.5,
        "min_fare": 80,
        "extra_eta": 2
    }
]

# Price multiplier per surge level (from the Surge Detection Agent)
SURGE_MULTIPLIERS = {
    "NORMAL": 1.0,
    "MODERATE": 1.2,
    "HIGH": 1.5,
    "CRITICAL": 1.8
}

rides = []


def _distance_km(pickup, drop, pickup_coords=None, drop_coords=None):
    """Straight-line distance between two zones, scaled to road distance."""

    a = pickup_coords or ZONE_COORDS[pickup]
    b = drop_coords or ZONE_COORDS[drop]

    lat1, lng1, lat2, lng2 = map(
        math.radians,
        [a["lat"], a["lng"], b["lat"], b["lng"]]
    )

    dlat = lat2 - lat1
    dlng = lng2 - lng1

    h = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    )

    straight = 2 * 6371 * math.asin(math.sqrt(h))

    # Roads are longer than a straight line
    return straight * 1.3


def estimate_fares(pickup, drop, pickup_coords=None, drop_coords=None):

    if not pickup or not drop or pickup_coords is None or drop_coords is None:
        raise ValueError("Choose valid pickup and dropoff locations")

    if pickup == drop:
        raise ValueError("Pickup and drop cannot be the same")

    distance = _distance_km(pickup, drop, pickup_coords, drop_coords)
    duration = max(3, round(distance / 22 * 60))

    pickup_zone = min(
        ZONE_DATA,
        key=lambda z: _distance_km("", "", pickup_coords, {"lat": z["lat"], "lng": z["lng"]})
    )["name"]

    # Surge level of the pickup zone
    live_areas = get_city_state()["areas"]
    nearest_live_area = min(
        live_areas,
        key=lambda area: _distance_km(
            "", "", pickup_coords, {"lat": area["lat"], "lng": area["lng"]}
        ),
        default=None,
    )
    alert = next(
        (a for a in surge_detection_agent()["alerts"]
         if nearest_live_area and a["area"] == nearest_live_area["name"]),
        None,
    )

    surge_level = alert["surge_level"] if alert else "NORMAL"
    multiplier = SURGE_MULTIPLIERS[surge_level]

    # More free drivers nearby means a shorter pickup time
    nearby = sum(
        1 for d in drivers
        if d["status"] == "available" and d["zone"] == pickup_zone
    )

    base_eta = max(2, 9 - min(nearby, 7))

    options = []

    for ride_type in RIDE_TYPES:

        raw = (
            ride_type["base"]
            + ride_type["per_km"] * distance
            + ride_type["per_min"] * duration
        )

        fare = max(ride_type["min_fare"], raw) * multiplier

        options.append({
            "id": ride_type["id"],
            "name": ride_type["name"],
            "description": ride_type["description"],
            "seats": ride_type["seats"],
            "eta_min": base_eta + ride_type["extra_eta"],
            "fare": int(5 * round(fare / 5))
        })

    return {
        "pickup": pickup,
        "drop": drop,
        "distance_km": round(distance, 1),
        "duration_min": duration,
        "surge_level": surge_level,
        "surge_multiplier": multiplier,
        "options": options
    }


def create_ride(pickup=None, drop=None, ride_type=None, pickup_coords=None, drop_coords=None):

    if pickup is None:
        pickup = random.choice(ZONES)

    if pickup_coords is None:
        z = ZONE_COORDS[pickup]
        pickup_coords = {"lat": z["lat"], "lng": z["lng"]}

    available_drops = [
        zone for zone in ZONES if zone != pickup
    ]

    if drop is None:
        drop = random.choice(available_drops)

    if drop_coords is None:
        z = ZONE_COORDS[drop]
        drop_coords = {"lat": z["lat"], "lng": z["lng"]}

    if not pickup or not drop or pickup_coords is None or drop_coords is None:
        raise ValueError("Choose valid pickup and dropoff locations")

    if pickup == drop:
        raise ValueError("Pickup and drop cannot be the same")

    distance = round(_distance_km(pickup, drop, pickup_coords, drop_coords), 1)
    duration = max(3, round(distance / 22 * 60))
    ride_type_name = None
    fare = None

    # The fare is always calculated on the server
    if ride_type is not None:

        estimate = estimate_fares(pickup, drop, pickup_coords, drop_coords)

        option = next(
            (o for o in estimate["options"] if o["id"] == ride_type),
            None
        )

        if option is None:
            raise ValueError("Unknown ride type")

        ride_type_name = option["name"]
        fare = option["fare"]

    ride = {
        "ride_id": str(uuid.uuid4())[:8],
        "pickup": pickup,
        "drop": drop,
        "pickup_coords": pickup_coords,
        "drop_coords": drop_coords,
        "ride_type": ride_type_name,
        "fare": fare,
        "distance_km": distance,
        "duration_min": duration,
        "status": "REQUESTED",
        "driver_id": None,
        "created_at": datetime.now().isoformat()
    }

    rides.append(ride)
    return ride


def get_all_rides():
    return rides


def create_customer_request():
    """Create a simulated request between two high-priority city areas."""
    live_areas = get_city_state()["areas"]
    if len(live_areas) < 2:
        raise ValueError("Not enough active city locations to create a request")
    pickup_area, drop_area = random.sample(live_areas, 2)
    pickup_zone = next(z for z in ZONE_DATA if z["name"] == pickup_area["zone_id"])
    drop_zone = next(z for z in ZONE_DATA if z["name"] == drop_area["zone_id"])
    pickup_coords = {"lat": pickup_zone["lat"], "lng": pickup_zone["lng"]}
    drop_coords = {"lat": drop_zone["lat"], "lng": drop_zone["lng"]}
    estimate = estimate_fares(
        pickup_zone["name"], drop_zone["name"], pickup_coords, drop_coords
    )
    ride_type = random.choice(estimate["options"])["id"]
    ride = create_ride(
        pickup_area["name"],
        drop_area["name"],
        ride_type,
        pickup_coords,
        drop_coords,
    )
    ride["customer"] = random.choice([
        "Aarav Sharma", "Priya Patel", "Kabir Singh", "Anaya Gupta",
        "Ishaan Verma", "Meera Kaur", "Reyansh Mehta", "Sara Khan",
    ])
    ride["customer_rating"] = round(random.uniform(4.2, 5.0), 1)
    return ride


def accept_ride(ride_id):
    ride = assign_driver(ride_id)
    ride["status"] = "ACCEPTED"
    return ride


def assign_driver(ride_id):

    ride = next(
        (r for r in rides if r["ride_id"] == ride_id),
        None
    )

    if ride is None:
        raise ValueError("Ride not found")

    if ride["status"] != "REQUESTED":
        raise ValueError("Ride is not available for assignment")

    available_drivers = [
        driver for driver in drivers
        if driver["status"] == "available"
    ]

    if not available_drivers:
        raise ValueError("No available drivers")

    # First preference: driver in pickup zone
    pickup_coords = ride.get("pickup_coords")
    selected_driver = min(
        available_drivers,
        key=lambda d: _distance_km("", "", pickup_coords, {"lat": d["lat"], "lng": d["lng"]})
    ) if pickup_coords else random.choice(available_drivers)

    selected_driver["status"] = "on_ride"

    ride["driver_id"] = selected_driver["id"]
    ride["status"] = "ASSIGNED"

    return ride


def update_ride_status(ride_id, new_status):

    valid_statuses = [
        "REQUESTED",
        "DECLINED",
        "ASSIGNED",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED"
    ]

    if new_status not in valid_statuses:
        raise ValueError("Invalid ride status")

    for ride in rides:

        if ride["ride_id"] == ride_id:

            if new_status in ["COMPLETED", "CANCELLED", "DECLINED"]:
                if ride["driver_id"] is not None:

                    for driver in drivers:
                        if driver["id"] == ride["driver_id"]:
                            driver["status"] = "available"
                            break

            ride["status"] = new_status
            return ride

    return None
