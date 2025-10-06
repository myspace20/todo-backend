const { SNSClient, SubscribeCommand } = require('@aws-sdk/client-sns');

const snsClient = new SNSClient();

exports.handler = async (event) => {
  try {
    if (!event.request.userAttributes.email) {
      throw new Error('Email attribute not found in Cognito event');
    }

    const email = event.request.userAttributes.email;
    const topicArn = process.env.NOTIFICATION_TOPIC_ARN;

    await snsClient.send(new SubscribeCommand({
      Protocol: 'email',
      TopicArn: topicArn,
      Endpoint: email,
    }));

    console.log(`Subscribed ${email} to SNS topic ${topicArn}`);
  } catch (error) {
    console.error('Error subscribing to SNS:', error);
  }

  return event; // Cognito expects the event to be returned
};