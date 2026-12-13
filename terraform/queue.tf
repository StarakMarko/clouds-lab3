resource "aws_sqs_queue" "measurements_dlq" {
  name                      = "${var.project}-measurements-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "measurements" {
  name                       = "${var.project}-measurements"
  visibility_timeout_seconds = 60

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.measurements_dlq.arn
    maxReceiveCount     = 3
  })
}
