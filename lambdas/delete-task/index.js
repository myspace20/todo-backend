const { DynamoDBClient, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');

const ddbClient = new DynamoDBClient();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Key,X-Amz-Date,X-Amz-Security-Token',
  'Access-Control-Allow-Methods': 'OPTIONS,GET,POST,PUT,DELETE',
};

exports.handler = async (event) => {
  try {
    const userId = event.requestContext.authorizer.claims.sub;
    const taskId = event.pathParameters.taskId;
    const tableName = process.env.TODO_TABLE_NAME;

    await ddbClient.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { PK: { S: `USER#${userId}` }, SK: { S: `TASK#${taskId}` } },
      UpdateExpression: 'SET #status = :deleted',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':deleted': { S: 'Deleted' } },
      ConditionExpression: 'attribute_exists(PK)',
    }));

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Task deleted' }),
    };
  } catch (error) {
    console.error('Error deleting task:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Failed to delete task' }),
    };
  }
};
