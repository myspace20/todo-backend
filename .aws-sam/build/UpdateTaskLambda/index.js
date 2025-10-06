const { DynamoDBClient, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');

const ddbClient = new DynamoDBClient();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Key,X-Amz-Date,X-Amz-Security-Token',
  'Access-Control-Allow-Methods': 'OPTIONS,GET,POST,PUT,DELETE',
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: '',
    };
  }

  try {
    const userId = event.requestContext.authorizer.claims.sub;
    const taskId = event.pathParameters.taskId;
    const body = JSON.parse(event.body || '{}');
    const { description, status, deadline } = body;

    if (!description && !status && !deadline) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'At least one of description, status, or deadline is required' }),
      };
    }

    const tableName = process.env.TODO_TABLE_NAME;

    let updateExpr = 'SET';
    const exprAttrNames = {};
    const exprAttrValues = {};

    if (description) {
      updateExpr += ' #desc = :desc,';
      exprAttrNames['#desc'] = 'description';
      exprAttrValues[':desc'] = { S: description };
    }

    if (status) {
      if (!['Pending', 'Completed', 'Expired', 'Deleted'].includes(status)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Invalid status value' }),
        };
      }
      updateExpr += ' #status = :status,';
      exprAttrNames['#status'] = 'status';
      exprAttrValues[':status'] = { S: status };
    }

    if (deadline) {
      const deadlineMs = Date.parse(deadline);
      if (isNaN(deadlineMs)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Invalid deadline format' }),
        };
      }
      const ttlSeconds = Math.floor(deadlineMs / 1000);
      updateExpr += ' #deadline = :deadline, #TTL = :ttl,';
      exprAttrNames['#deadline'] = 'deadline';
      exprAttrNames['#TTL'] = 'TTL';
      exprAttrValues[':deadline'] = { N: `${deadlineMs}` };
      exprAttrValues[':ttl'] = { N: `${ttlSeconds}` };
    }

    updateExpr = updateExpr.slice(0, -1); // remove trailing comma

    await ddbClient.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { PK: { S: `USER#${userId}` }, SK: { S: `TASK#${taskId}` } },
      UpdateExpression: updateExpr,
      ExpressionAttributeNames: exprAttrNames,
      ExpressionAttributeValues: exprAttrValues,
      ConditionExpression: 'attribute_exists(PK)',
    }));

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Task updated' }),
    };
  } catch (error) {
    console.error('Error updating task:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Failed to update task' }),
    };
  }
};
