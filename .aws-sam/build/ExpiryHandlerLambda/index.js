const { DynamoDBClient, GetItemCommand, UpdateItemCommand, DeleteItemCommand } = require('@aws-sdk/client-dynamodb');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const ddbClient = new DynamoDBClient();
const snsClient = new SNSClient();

exports.handler = async (event) => {
  try {
    for (const record of event.Records) {
      const message = JSON.parse(record.body);
      const { action, taskId, userId } = message;
      const tableName = process.env.TODO_TABLE_NAME;

      if (action === 'expire') {
        // Check task status
        const getResp = await ddbClient.send(new GetItemCommand({
          TableName: tableName,
          Key: { PK: { S: `USER#${userId}` }, SK: { S: `TASK#${taskId}` } },
        }));

        if (getResp.Item && getResp.Item.status.S === 'Pending') {
          // Update to Expired
          await ddbClient.send(new UpdateItemCommand({
            TableName: tableName,
            Key: { PK: { S: `USER#${userId}` }, SK: { S: `TASK#${taskId}` } },
            UpdateExpression: 'SET #status = :expired',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: { ':expired': { S: 'Expired' } },
          }));

          // Send notification
          await snsClient.send(new PublishCommand({
            TopicArn: process.env.NOTIFICATION_TOPIC_ARN,
            Message: `Task ${taskId} has expired.`,
            Subject: 'Task Expired',
          }));
          console.log(`Task ${taskId} marked as Expired and notification sent`);
        }
      } else if (action === 'cancel') {
        // Delete expiry item
        await ddbClient.send(new DeleteItemCommand({
          TableName: tableName,
          Key: { PK: { S: `USER#${userId}` }, SK: { S: `EXPIRY#${taskId}` } },
        }));
        console.log(`Expiry item for task ${taskId} deleted`);
      }
    }
  } catch (error) {
    console.error('Error processing SQS message:', error);
    throw error;
  }
};