const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');

const sqsClient = new SQSClient();

exports.handler = async (event) => {
  try {
    for (const record of event.Records) {
      const { eventName, dynamodb } = record;

      if (eventName === 'REMOVE' && dynamodb.OldImage && dynamodb.OldImage.SK.S.startsWith('EXPIRY#')) {
        // Task expiry event from TTL
        const taskId = dynamodb.OldImage.taskId.S;
        const userId = dynamodb.OldImage.userId.S;
        await sqsClient.send(new SendMessageCommand({
          QueueUrl: process.env.EXPIRY_QUEUE_URL,
          MessageBody: JSON.stringify({ action: 'expire', taskId, userId }),
          MessageGroupId: taskId,
          MessageDeduplicationId: `${taskId}-expire-${Date.now()}`,
        }));
        console.log(`Sent expiry message for task ${taskId} to SQS`);
      } else if (eventName === 'MODIFY' && dynamodb.NewImage && dynamodb.OldImage && dynamodb.NewImage.SK.S.startsWith('TASK#')) {
        // Task status change
        const newStatus = dynamodb.NewImage.status.S;
        const oldStatus = dynamodb.OldImage.status.S;
        if ((newStatus === 'Completed' || newStatus === 'Deleted') && oldStatus === 'Pending') {
          const taskId = dynamodb.NewImage.taskId.S;
          const userId = dynamodb.NewImage.PK.S.split('#')[1];
          await sqsClient.send(new SendMessageCommand({
            QueueUrl: process.env.EXPIRY_QUEUE_URL,
            MessageBody: JSON.stringify({ action: 'cancel', taskId, userId }),
            MessageGroupId: taskId,
            MessageDeduplicationId: `${taskId}-cancel-${Date.now()}`,
          }));
          console.log(`Sent cancel message for task ${taskId} to SQS`);
        }
      }
    }
  } catch (error) {
    console.error('Error processing stream event:', error);
    throw error;
  }
};