import unittest

from rider_manager import (
    accept_ride,
    create_ride,
    estimate_fares,
    update_ride_status,
)


class RideManagerTests(unittest.TestCase):
    def test_created_ride_includes_distance_and_duration(self):
        ride = create_ride(
            pickup="Pickup",
            drop="Drop",
            pickup_coords={"lat": 30.82, "lng": 75.75},
            drop_coords={"lat": 30.98, "lng": 75.95},
        )

        self.assertGreater(ride["distance_km"], 0)
        self.assertGreater(ride["duration_min"], 0)

    def test_declined_ride_status_is_supported(self):
        ride = create_ride(
            pickup="Pickup",
            drop="Drop",
            pickup_coords={"lat": 30.82, "lng": 75.75},
            drop_coords={"lat": 30.98, "lng": 75.95},
        )

        result = update_ride_status(ride["ride_id"], "DECLINED")

        self.assertEqual(result["status"], "DECLINED")

    def test_accept_ride_remains_available_to_read(self):
        ride = create_ride(
            pickup="Pickup",
            drop="Drop",
            pickup_coords={"lat": 30.82, "lng": 75.75},
            drop_coords={"lat": 30.98, "lng": 75.95},
        )

        accepted = accept_ride(ride["ride_id"])

        self.assertEqual(accepted["status"], "ACCEPTED")


if __name__ == "__main__":
    unittest.main()
