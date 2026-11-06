
from simulation import get_city_state, drivers


# AGENT 1: DEMAND PREDICTOR

def demand_prediction_agent():

    city = get_city_state()
    predictions = []

    for area in city["areas"]:

        requests = area["requests"]
        available = area["drivers"]

        shortage = max(0, requests - (available * 2))

        predicted = round(
            requests * 0.15 + shortage * 0.25
        )

        predictions.append({
            "area": area["name"],
            "current_requests": requests,
            "available_drivers": available,
            "predicted_extra_requests": predicted,
            "predicted_15min_demand": requests + predicted
        })

    predictions.sort(
        key=lambda x: x["predicted_15min_demand"],
        reverse=True
    )

    return {
        "agent": "Demand Prediction Agent",
        "forecast_minutes": 15,
        "predictions": predictions,
        "top_area": predictions[0]["area"]
    }


# AGENT 2: SMART DRIVER MATCHING / RECOMMENDATION

def driver_matching_agent():

    city = get_city_state()

    recommendations = []

    for area in city["areas"]:

        requests = area["requests"]
        available = area["drivers"]

        demand_score = area["demand"]

        if available == 0 and requests > 0:
            priority = "CRITICAL"

        elif requests > available * 2:
            priority = "HIGH"

        else:
            priority = "NORMAL"

        recommendations.append({
            "area": area["name"],
            "available_drivers": available,
            "pending_requests": requests,
            "demand_score": demand_score,
            "priority": priority
        })

    recommendations.sort(
        key=lambda x: (
            x["demand_score"],
            x["pending_requests"] /
            max(x["available_drivers"], 1)
        ),
        reverse=True
    )

    return {
        "agent": "Driver Matching Agent",
        "best_area": recommendations[0]["area"],
        "recommendations": recommendations
    }


# AGENT 3: SURGE DETECTION

def surge_detection_agent():

    city = get_city_state()
    alerts = []

    for area in city["areas"]:

        requests = area["requests"]
        available = area["drivers"]

        ratio = requests / max(available, 1)

        if ratio >= 5:
            level = "CRITICAL"

        elif ratio >= 3:
            level = "HIGH"

        elif ratio >= 1.5:
            level = "MODERATE"

        else:
            level = "NORMAL"

        alerts.append({
            "area": area["name"],
            "surge_level": level,
            "request_driver_ratio": round(ratio, 2),
            "message": (
                f"{level} demand detected in {area['name']}"
            )
        })

    return {
        "agent": "Surge Detection Agent",
        "alerts": alerts
    }
