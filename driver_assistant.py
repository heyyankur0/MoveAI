
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from openai import AsyncOpenAI
from agents import (
    Agent,
    Runner,
    function_tool,
    OpenAIChatCompletionsModel,
    set_tracing_disabled,
)

from simulation import get_city_state

load_dotenv(Path(__file__).with_name(".env"))

# Connect to Groq
groq_api_key = os.getenv("GROQ_API_KEY")

if not groq_api_key:
    raise ValueError("GROQ_API_KEY is missing from backend/.env")

client = AsyncOpenAI(
    api_key=groq_api_key,
    base_url="https://api.groq.com/openai/v1"
)

set_tracing_disabled(True)

# Groq model
model = OpenAIChatCompletionsModel(
    model="openai/gpt-oss-20b",
    openai_client=client
)

# TOOL: Inspect city information
@function_tool
def get_city_information(query: str = "") -> str:
    print("CITY INFORMATION TOOL CALLED!")
    """
    Retrieve current ride demand, available drivers
    and locations across the simulated city.
    """
    city = get_city_state()

    return json.dumps({
        "active_drivers": city["active_drivers"],
        "ride_requests": city["ride_requests"],
        "areas": city["areas"]
    })


# CREATE AI AGENT
driver_assistant = Agent(
    name="MoveAI Driver Assistant",

    instructions="""
    You are MoveAI, an intelligent ride-hailing
    driver assistant.

    Rules:
    1. Use get_city_information to inspect live city data.
    2. Recommend areas with high demand and fewer drivers.
    3. Explain why you recommend a location.
    4. Never invent live driver counts or ride requests.
    5. Be concise, friendly and practical.
    6. If data is unavailable, say so.
    7. Do not claim that a ride or payment has been completed.
    """,

    model=model,
    tools=[get_city_information]
)


# RUN THE AGENT
async def ask_driver_assistant(question: str):

    result = await Runner.run(
        driver_assistant,
        question
    )

    return result.final_output
