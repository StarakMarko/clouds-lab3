data "archive_file" "process" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/process"
  output_path = "${path.module}/build/process.zip"
}

resource "aws_iam_role" "process" {
  name               = "${var.project}-process"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "process_logs" {
  role       = aws_iam_role.process.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "process" {
  role = aws_iam_role.process.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"]
        Resource = aws_sqs_queue.measurements.arn
      },
      {
        Effect   = "Allow"
        Action   = "rds-data:ExecuteStatement"
        Resource = aws_rds_cluster.main.arn
      },
      {
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = aws_rds_cluster.main.master_user_secret[0].secret_arn
      },
      {
        Effect   = "Allow"
        Action   = "dynamodb:PutItem"
        Resource = aws_dynamodb_table.raw.arn
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "process" {
  name              = "/aws/lambda/${var.project}-process"
  retention_in_days = 7
}

resource "aws_lambda_function" "process" {
  function_name    = "${var.project}-process"
  role             = aws_iam_role.process.arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  timeout          = 10
  filename         = data.archive_file.process.output_path
  source_code_hash = data.archive_file.process.output_base64sha256

  environment {
    variables = {
      DB_CLUSTER_ARN = aws_rds_cluster.main.arn
      DB_SECRET_ARN  = aws_rds_cluster.main.master_user_secret[0].secret_arn
      DB_NAME        = aws_rds_cluster.main.database_name
      RAW_TABLE      = aws_dynamodb_table.raw.name
    }
  }

  depends_on = [aws_cloudwatch_log_group.process]
}

resource "aws_lambda_event_source_mapping" "process" {
  event_source_arn        = aws_sqs_queue.measurements.arn
  function_name           = aws_lambda_function.process.arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]
}
