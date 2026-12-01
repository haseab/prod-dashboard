// import prisma from "@/app/lib/prisma"; // TEMPORARILY DISABLED - see taskBacklogHistory comment
// import { updateBacklogToDb } from "@/app/lib/server-utils";
import { sendAlert } from "@/app/lib/server-utils";
import { MetricsResponse } from "@/types";

// let prevTaskBacklogNumber = 0;
// let prevFlowColour = "";
// let count = 0;
// let interval = 240;
// let neutral = false;

export const revalidate = 15;

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    console.log("-----------------------");
    console.log("about to fetch time data");

    const url = new URL(request.url);
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");

    const data = await fetchTimeData({ startDate, endDate });

    if (!data) {
      await sendAlert(
        "Data is undefined - Check server logs.",
        "timetracking.live Error",
        0
      );
      return new Response(
        JSON.stringify({
          error: "Data is undefined - Check server logs.",
        }),
        {
          status: 500,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        }
      );
    }

    // Check if the response is an error
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      "status" in data
    ) {
      console.log("Server returned error:", data);

      // Don't send alert for maintenance mode
      if (data.status !== 503) {
        await sendAlert(
          `Server error: ${data.error} (status: ${data.status})`,
          "timetracking.live Error",
          0
        );
      } else {
        console.log("DeepLog data is unavailable - no alert sent");
      }

      return new Response(
        JSON.stringify({
          error: `Server Error: ${data.error}`,
        }),
        {
          status: data.status || 500,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        }
      );
    }

    // Backlog fields intentionally not consumed while the Python payload is disabled.
    // const { taskBacklog, neutralActivity, taskBacklogDetails, scope, adjustedAmount } =
    //   data.data as MetricsResponse;
    // const currentFlowColour =
    //   data.data.flow > 2.5
    //     ? "red"
    //     : data.data.flow > 1.5
    //     ? "purple"
    //     : data.data.flow > 0.8334
    //     ? "green"
    //     : data.data.flow > 0.4167
    //     ? "blue"
    //     : "default";
    // neutral = neutralActivity;
    // console.log("prevTaskBacklogNumber", prevTaskBacklogNumber);
    // console.log("taskBacklog", taskBacklog);
    // console.log("scope", scope);
    // console.log("adjustedAmount", adjustedAmount);
    // console.log("prevFlowColour", prevFlowColour);
    // console.log("currentFlowColour", currentFlowColour);
    // prevFlowColour = currentFlowColour;
    // if (count >= interval) {
    //   console.log("time to update db");
    //   await updateBacklogToDb(taskBacklog, taskBacklogDetails, scope, adjustedAmount);
    //   prevTaskBacklogNumber = taskBacklog;
    //   count = 0;
    // }

    const {
      unplannedTimeList,
      totalFlowList,
      productiveFlowList,
      n1HUTList,
      nw1HUTList,
      w1HUTList,
      unproductiveList,
      hoursFreeList,
      distractionCountList,
      efficiencyList,
      productiveList,
      flow,
      startDate: responseStartDate,
      endDate: responseEndDate,
      currentActivity,
      currentActivityStartTime,
    } = data.data as MetricsResponse;

    return new Response(
      JSON.stringify({
        updatedAt: data.updatedAt,
        data: {
          unplannedTimeList,
          totalFlowList,
          productiveFlowList,
          n1HUTList,
          nw1HUTList,
          w1HUTList,
          unproductiveList,
          hoursFreeList,
          distractionCountList,
          efficiencyList,
          productiveList,
          flow,
          startDate: responseStartDate,
          endDate: responseEndDate,
          currentActivity,
          currentActivityStartTime,
        },
      }),
      {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      }
    );
  } catch (error) {
    console.log("returning server error");
    console.error(error);
    await sendAlert(
      `API Error: ${error instanceof Error ? error.message : "Unknown error"}`,
      "timetracking.live Error",
      0
    );
    return new Response(
      JSON.stringify({
        error: "time entries are labeled incorrectly. check server logs",
      }),
      {
        status: 500,
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      }
    );
  }
}

async function fetchTimeData({ startDate, endDate }: {
  startDate: string | null;
  endDate: string | null;
}) {
  const base = process.env.SERVER_URL;
  if (!base) return { status: 503, error: "DeepLog metrics are not configured." };
  const url = new URL(startDate && endDate ? "/metricsdate" : "/metrics", base);
  if (startDate && endDate) {
    url.searchParams.set("startDate", startDate);
    url.searchParams.set("endDate", endDate);
  }
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(60000) });
    const result = await response.json();
    if (!response.ok || !result.data || (result.status && result.status !== 200)) {
      return { status: 503, error: "DeepLog metrics are temporarily unavailable." };
    }
    return result;
  } catch {
    return { status: 503, error: "DeepLog metrics are temporarily unavailable." };
  }
}
