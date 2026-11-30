
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional
import json
import logging
import os
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from dotenv import load_dotenv

from simulation import get_city_state, run_simulation_tick

from mobility_agents import (
    demand_prediction_agent,
    driver_matching_agent,
    surge_detection_agent
)

from driver_assistant import ask_driver_assistant

# RIDE MANAGEMENT IMPORTS
from rider_manager import (
    create_ride,
    get_all_rides,
    assign_driver,
    create_customer_request,
    accept_ride,
    update_ride_status,
    estimate_fares
)

load_dotenv(Path(__file__).with_name(".env"))

logger = logging.getLogger(__name__)

app = FastAPI(title="MoveAI Smart Mobility AI")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "https://moveai-frontend.vercel.app",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

frontend_dist = Path(__file__).resolve().parent / "static"


@app.get("/", include_in_schema=False)
def home():
    if frontend_dist.is_dir():
        return FileResponse(frontend_dist / "index.html")
    return {"message": "MoveAI AI system is running!"}


class ChatRequest(BaseModel):
    question: str


class EstimateRequest(BaseModel):
    pickup: str
    drop: str
    pickup_coords: dict[str, float]
    drop_coords: dict[str, float]


class RideRequest(BaseModel):
    pickup: Optional[str] = None
    drop: Optional[str] = None
    ride_type: Optional[str] = None
    pickup_coords: Optional[dict[str, float]] = None
    drop_coords: Optional[dict[str, float]] = None


@app.get("/places/reverse")
def reverse_place(lat: float, lng: float):
    if not -90 <= lat <= 90 or not -180 <= lng <= 180:
        raise HTTPException(status_code=400, detail="Invalid coordinates")

    params = urlencode({"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 16})
    url = "https://nominatim.openstreetmap.org/reverse?" + params
    request = Request(
        url,
        headers={"User-Agent": "MoveAI/1.0 (https://github.com/heyyankur0/MoveAI)"},
    )
    try:
        with urlopen(request, timeout=5) as response:
            data = json.load(response)
    except (URLError, TimeoutError) as error:
        logger.warning("Reverse geocoding request failed: %s", error)
        raise HTTPException(
            status_code=502,
            detail="Place name lookup is temporarily unavailable",
        ) from error

    address = data.get("address", {})
    name = next(
        (
            address[key]
            for key in (
                "neighbourhood",
                "suburb",
                "residential",
                "village",
                "town",
                "city_district",
                "road",
                "city",
                "county",
            )
            if isinstance(address.get(key), str) and address[key].strip()
        ),
        data.get("name") or data.get("display_name", "Ludhiana").split(",")[0],
    )
    return {"name": name}


# SIMULATION ENDPOINTS

@app.get("/simulation/state")
def simulation_state():
    return get_city_state()


@app.post("/simulation/tick")
def simulation_tick():
    return run_simulation_tick()


@app.get("/city")
def city_data():
    return get_city_state()["areas"]


# AI AGENT ENDPOINTS

@app.get("/agents/demand")
def demand_agent():
    return demand_prediction_agent()


@app.get("/agents/matching")
def matching_agent():
    return driver_matching_agent()


@app.get("/agents/surge")
def surge_agent():
    return surge_detection_agent()


# DRIVER ASSISTANT CHAT

@app.post("/agents/chat")
async def driver_chat(request: ChatRequest):

    if not os.getenv("GROQ_API_KEY"):
        raise HTTPException(
            status_code=503,
            detail="Groq API key is not configured."
        )

    try:
        answer = await ask_driver_assistant(request.question)

        return {
            "agent": "MoveAI Driver Assistant",
            "answer": answer
        }

    except Exception:
        logger.exception("Driver assistant request failed")

        raise HTTPException(
            status_code=500,
            detail="AI assistant failed. Check backend logs."
        )


# RIDE MANAGEMENT ENDPOINTS

# FARE ESTIMATE (distance, ETA, surge pricing per ride type)

@app.post("/rides/estimate")
def estimate_ride_fares(request: EstimateRequest):

    try:
        return estimate_fares(request.pickup, request.drop, request.pickup_coords, request.drop_coords)

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


@app.post("/rides")
def create_new_ride(request: Optional[RideRequest] = None):

    try:
        if request is None:
            return create_ride()

        return create_ride(
            request.pickup,
            request.drop,
            request.ride_type,
            request.pickup_coords,
            request.drop_coords
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


@app.get("/rides")
def list_rides():
    return get_all_rides()


# INCOMING CUSTOMER REQUEST (simulated customer asks for a ride)

@app.post("/rides/incoming")
def incoming_ride_request():
    return create_customer_request()


# DRIVER ACCEPTS A REQUEST

@app.post("/rides/{ride_id}/accept")
def accept_ride_request(ride_id: str):

    try:
        return accept_ride(ride_id)

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# AUTOMATIC DRIVER ASSIGNMENT

@app.post("/rides/{ride_id}/assign")
def assign_ride_driver(ride_id: str):

    try:
        return assign_driver(ride_id)

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# UPDATE RIDE STATUS

@app.patch("/rides/{ride_id}/status")
def change_ride_status(ride_id: str, status: str):

    try:
        ride = update_ride_status(ride_id, status)

        if ride is None:
            raise HTTPException(
                status_code=404,
                detail="Ride not found"
            )

        return ride

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


if frontend_dist.is_dir():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
