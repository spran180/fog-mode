# Fog Mode API Lambda

This Lambda handles `POST /journeys` from API Gateway HTTP API.

## Environment
- `TRIPS_TABLE_NAME=FogModeTrips`

## Runtime
Node.js 22.x, handler `index.handler`.

## IAM
Execution role requires:
- `dynamodb:PutItem` on the FogModeTrips table.
- `AWSLambdaBasicExecutionRole` for CloudWatch Logs.

## API Gateway
Create an HTTP API Lambda integration targeting this function.
Route: `POST /journeys`.
Attach a JWT authorizer for the Cognito User Pool. Configure issuer:
`https://cognito-idp.<region>.amazonaws.com/<user-pool-id>`
and audience as the Cognito app client ID. Identity source:
`$request.header.Authorization`.

The Lambda reads the verified subject from
`requestContext.authorizer.jwt.claims.sub`; it never trusts a user ID in the request body.

## Deploy
Run `npm install`, zip `index.mjs package.json package-lock.json node_modules`,
and upload the ZIP to Lambda.
