data "archive_file" "upload" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/upload"
  output_path = "${path.module}/build/upload.zip"
}

resource "aws_iam_role" "upload" {
  name               = "${var.project}-upload"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "upload_logs" {
  role       = aws_iam_role.upload.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "upload" {
  role = aws_iam_role.upload.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.camera.arn}/camera/*"
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "upload" {
  name              = "/aws/lambda/${var.project}-upload"
  retention_in_days = 7
}

resource "aws_lambda_function" "upload" {
  function_name    = "${var.project}-upload"
  role             = aws_iam_role.upload.arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  filename         = data.archive_file.upload.output_path
  source_code_hash = data.archive_file.upload.output_base64sha256

  environment {
    variables = {
      BUCKET  = aws_s3_bucket.camera.bucket
      API_KEY = var.api_key
    }
  }

  depends_on = [aws_cloudwatch_log_group.upload]
}

resource "aws_apigatewayv2_integration" "upload" {
  api_id                 = aws_apigatewayv2_api.ingest.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.upload.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "post_upload" {
  api_id    = aws_apigatewayv2_api.ingest.id
  route_key = "POST /uploads"
  target    = "integrations/${aws_apigatewayv2_integration.upload.id}"
}

resource "aws_lambda_permission" "api_invoke_upload" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.upload.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.ingest.execution_arn}/*/*"
}
