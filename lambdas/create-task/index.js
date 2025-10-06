const { DynamoDBClient, BatchWriteItemCommand } = require('@aws-sdk/client-dynamodb');
const crypto = require('crypto');

const ddbClient = new DynamoDBClient();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Key,X-Amz-Date,X-Amz-Security-Token',
  'Access-Control-Allow-Methods': 'OPTIONS,GET,POST,PUT,DELETE',
};

exports.handler = async (event) => {
  // Handle preflight OPTIONS requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: '',
    };
  }

  try {
    const userId = event.requestContext.authorizer.claims.sub; // Cognito user ID
    const body = JSON.parse(event.body || '{}');

    const description = body.description;
    if (!description) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Description is required' }),
      };
    }

    // Parse deadline from ISO string or default to 5 minutes from now
    let deadlineMs;
    if (body.deadline) {
      const parsed = Date.parse(body.deadline); // ISO string -> milliseconds
      if (isNaN(parsed)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Invalid deadline format' }),
        };
      }
      deadlineMs = parsed;
    } else {
      deadlineMs = Date.now() + 5 * 60 * 1000; // Default 5 minutes
    }

    const ttlSeconds = Math.floor(deadlineMs / 1000); // For DynamoDB TTL
    const taskId = crypto.randomUUID();
    const tableName = process.env.TODO_TABLE_NAME;

    // Write task and expiry item
    await ddbClient.send(new BatchWriteItemCommand({
      RequestItems: {
        [tableName]: [
          {
            PutRequest: {
              Item: {
                PK: { S: `USER#${userId}` },
                SK: { S: `TASK#${taskId}` },
                taskId: { S: taskId },
                userId: { S: userId },
                description: { S: description },
                status: { S: 'Pending' },
                deadline: { N: `${deadlineMs}` },
              },
            },
          },
          {
            PutRequest: {
              Item: {
                PK: { S: `USER#${userId}` },
                SK: { S: `EXPIRY#${taskId}` },
                taskId: { S: taskId },
                userId: { S: userId },
                TTL: { N: `${ttlSeconds}` },
              },
            },
          },
        ],
      },
    }));

    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({ taskId, deadline: new Date(deadlineMs).toISOString() }),
    };
  } catch (error) {
    console.error('Error creating task:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Failed to create task' }),
    };
  }
};
