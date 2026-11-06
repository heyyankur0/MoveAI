import random
from datetime import datetime


# Approximate Ludhiana simulation boundary. Demand and drivers are distributed
# through small cells across the whole city instead of a few fixed hubs.
CITY_BOUNDS = {"south": 30.82, "north": 30.98, "west": 75.75, "east": 75.95}
CELL_SIZE = 0.01

ZONES = []
for row, lat in enumerate(
    [CITY_BOUNDS["south"] + CELL_SIZE * (i + 0.5) for i in range(16)]
):
    for col, lng in enumerate(
        [CITY_BOUNDS["west"] + CELL_SIZE * (i + 0.5) for i in range(20)]
    ):
        ZONES.append({
            "name": f"cell_{row}_{col}",
            "lat": lat,
            "lng": lng,
            "requests": random.randint(0, 18),
        })

ZONE_BY_NAME = {zone["name"]: zone for zone in ZONES}


def _random_city_point():
    return (
        random.uniform(CITY_BOUNDS["south"], CITY_BOUNDS["north"]),
        random.uniform(CITY_BOUNDS["west"], CITY_BOUNDS["east"]),
    )


def _cell_for(lat, lng):
    row = min(15, max(0, int((lat - CITY_BOUNDS["south"]) / CELL_SIZE)))
    col = min(19, max(0, int((lng - CITY_BOUNDS["west"]) / CELL_SIZE)))
    return ZONES[row * 20 + col]


drivers = []
for i in range(100):
    lat, lng = _random_city_point()
    cell = _cell_for(lat, lng)
    drivers.append({
        "id": f"D{i + 1:03}",
        "vehicle": random.choice(["car", "car", "bike"]),
        "zone": cell["name"],
        "lat": lat,
        "lng": lng,
        "status": random.choice(["available", "available", "available", "on_ride"]),
    })

total_requests = sum(zone["requests"] for zone in ZONES)
completed_rides = 184
total_generated = total_requests


def get_city_state():
    area_data = []
    for zone in ZONES:
        available = [d for d in drivers if d["zone"] == zone["name"] and d["status"] == "available"]
        on_ride = [d for d in drivers if d["zone"] == zone["name"] and d["status"] == "on_ride"]
        total_here = len(available) + len(on_ride)
        if zone["requests"] == 0 and total_here == 0:
            continue

        area_data.append({
            "name": f"Driver area · {zone['lat']:.3f}, {zone['lng']:.3f}",
            "zone_id": zone["name"],
            "requests": zone["requests"],
            "drivers": len(available),
            "on_ride": len(on_ride),
            "demand": min(100, round(zone["requests"] / max(total_here, 1) * 10)),
            "lat": zone["lat"],
            "lng": zone["lng"],
        })

    # Keep the dashboard readable while ranking cells across the entire city.
    area_data.sort(key=lambda area: (area["demand"], area["requests"]), reverse=True)
    active_drivers = sum(1 for d in drivers if d["status"] == "available")
    return {
        "active_drivers": active_drivers,
        "total_drivers": len(drivers),
        "ride_requests": total_requests,
        "completed_rides": completed_rides,
        "average_wait": round(max(2, 8 - completed_rides / max(total_requests, 1) * 3), 1),
        "areas": area_data[:12],
        "drivers": drivers,
        "last_updated": datetime.now().isoformat(),
    }


def run_simulation_tick():
    global total_requests, completed_rides, total_generated

    new_requests = random.randint(1, 5)
    total_requests += new_requests
    total_generated += new_requests
    for _ in range(new_requests):
        target = random.choices(ZONES, weights=[z["requests"] + 1 for z in ZONES], k=1)[0]
        target["requests"] += 1

    for driver in drivers:
        if driver["status"] == "available" and random.random() < 0.08:
            driver["lat"], driver["lng"] = _random_city_point()
            driver["zone"] = _cell_for(driver["lat"], driver["lng"])["name"]

    for driver in drivers:
        if driver["status"] == "on_ride" and random.random() < 0.20:
            driver["status"] = "available"
            completed_rides += 1

    for zone in ZONES:
        if zone["requests"] <= 0:
            continue
        available = [d for d in drivers if d["zone"] == zone["name"] and d["status"] == "available"]
        if available and random.random() < 0.5:
            random.choice(available)["status"] = "on_ride"
            zone["requests"] -= 1

    return get_city_state()
