# Fog Mode Monitoring Lambda

This Lambda is designed to be invoked by one EventBridge Scheduler schedule. It queries due journeys from the `MonitoringIndex` GSI, claims each journey with a conditional lock, retrieves transport status, evaluates each connection, writes the result to DynamoDB, and publishes SNS notifications when the risk status changes.

## Important schema assumptions

Base table: `FogModeTrips`
- Partition key: `userSub` (String)
- Sort key: `journeyId` (String)

GSI: `MonitoringIndex`
- Partition key: `monitoringStatus` (String)
- Sort key: `nextCheckAt` (String)
- Projection: `ALL` recommended for this MVP

Journey item example:

```json
{
  "userSub": "COGNITO_SUB_VALUE",
  "journeyId": "journey-123",
  "monitoringStatus": "ACTIVE",
  "nextCheckAt": "2026-12-18T10:00:00.000Z",
  "transferMinutes": 45,
  "lastAlertedStatus": null,
  "notificationTargetArn": "arn:aws:sns:REGION:ACCOUNT_ID:endpoint/GCM/APP/ENDPOINT_ID",
  "legs": [
    {
      "mode": "FLIGHT",
      "serviceNumber": "AI101",
      "originCode": "DEL",
      "destinationCode": "BOM",
      "scheduledDeparture": "2026-12-20T02:00:00.000Z",
      "scheduledArrival": "2026-12-20T04:15:00.000Z",
      "transferMinutesAfter": 45
    },
    {
      "mode": "FLIGHT",
      "serviceNumber": "6E202",
      "originCode": "BOM",
      "destinationCode": "BLR",
      "scheduledDeparture": "2026-12-20T05:30:00.000Z",
      "scheduledArrival": "2026-12-20T07:00:00.000Z"
    }
  ]
}
```

All stored journey timestamps and `nextCheckAt` must be ISO-8601 strings with an explicit timezone, preferably normalized to UTC (`.toISOString()`). Do not store timezone-less values such as `2026-12-20 14:30`.

## Deploy

Use Node.js 24.x or another currently supported Node.js Lambda runtime. From this directory:

```bash
npm install
npm run check
zip -r fogmode-monitoring-lambda.zip index.mjs package.json node_modules
```

Upload `fogmode-monitoring-lambda.zip` to Lambda. Set the handler to `index.handler` (for the `index.mjs` file).

## Environment variables

- `TRIPS_TABLE_NAME=FogModeTrips`
- `MONITORING_INDEX_NAME=MonitoringIndex`
- `SNS_TOPIC_ARN=arn:aws:sns:REGION:ACCOUNT_ID:INTERNAL_ONLY_TOPIC` (optional; trusted backend dispatcher only)
- `AIRLABS_API_KEY=YOUR_SERVER_SIDE_AIRLABS_KEY`

For direct mobile push, store the user's SNS Platform Endpoint ARN in `notificationTargetArn` on the journey (or look it up from the user's profile). The function prefers this user-specific ARN. Do not publish private trip details to a shared SNS topic that directly broadcasts to all users. A shared topic is acceptable only when its subscribers are trusted backend services that route each message to the correct user.
- `MAX_JOURNEYS_PER_RUN=5`
- `PROVIDER_TIMEOUT_MS=8000`
- `MAX_PROVIDER_AGE_SECONDS=1800`
- `LOCK_SECONDS=300`
- `FAILURE_RETRY_MINUTES=2`

This starter reads the AirLabs key from a Lambda environment variable. Never commit the key or expose it through a `NEXT_PUBLIC_` variable. For a production deployment, switch the adapter to retrieve the key from AWS Secrets Manager and add `secretsmanager:GetSecretValue` to the Lambda execution role.

## IAM permissions

Attach `AWSLambdaBasicExecutionRole` to the Lambda execution role. Add a policy like this, replacing the placeholders:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["dynamodb:Query"],
      "Resource": [
        "arn:aws:dynamodb:REGION:ACCOUNT_ID:table/FogModeTrips",
        "arn:aws:dynamodb:REGION:ACCOUNT_ID:table/FogModeTrips/index/MonitoringIndex"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["dynamodb:UpdateItem"],
      "Resource": "arn:aws:dynamodb:REGION:ACCOUNT_ID:table/FogModeTrips"
    },
    {
      "Effect": "Allow",
      "Action": ["sns:Publish"],
      "Resource": [
        "arn:aws:sns:REGION:ACCOUNT_ID:INTERNAL_ONLY_TOPIC",
        "arn:aws:sns:REGION:ACCOUNT_ID:endpoint/GCM/APP/ENDPOINT_ID"
      ]
    }
  ]
}
```

Remove the SNS statement if you have not created a topic yet.

## Provider adapters

- AirLabs flight adapter is implemented using `/api/v9/flight` and Unix timestamp fields.
- `fetchRailRadarStatus()` is intentionally a stub. Add the exact RailRadar endpoint, auth, and response-to-normalized-field mapping there.
- `fetchBusStatus()` is intentionally a stub. Add your bus tracking provider or GTFS-Realtime trip/vehicle mapping there.

The train/bus stubs return an `UNKNOWN` leg status through the caller's error handling. The overall journey will not be marked `SAFE` while a connection cannot be verified.

## Risk policy used in this MVP

`transfer margin = next departure - arriving leg estimated arrival - required transfer minutes`

- `MISSED`: margin <= 0 minutes
- `HIGH_RISK`: margin <= 15 minutes
- `AT_RISK`: margin <= 30 minutes
- `SAFE`: margin > 30 minutes
- `UNKNOWN`: arriving service data is stale/missing, there is no live arrival estimate, or required timestamps are unavailable

These are product heuristics, not transport-operator guarantees. Validate them against the airports/stations and the actual transfer requirements you support.

## Schedule cadence

EventBridge can trigger every minute, while this Lambda sets each journey's next check time adaptively:
- More than 24 hours to next scheduled departure: 60 minutes
- 6–24 hours: 15 minutes
- 1–6 hours: 5 minutes
- Within 1 hour: 1 minute
- No future scheduled departure: 5 minutes

The cadence is a starting heuristic. Tune it to provider quotas and plan limits.
