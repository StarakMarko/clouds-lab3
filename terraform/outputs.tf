output "ingest_url" {
  value = "${aws_apigatewayv2_api.ingest.api_endpoint}/measurements"
}

output "upload_url" {
  value = "${aws_apigatewayv2_api.ingest.api_endpoint}/uploads"
}

output "history_url" {
  value = "${aws_apigatewayv2_api.ingest.api_endpoint}/sensors/{sensor_id}/history"
}

output "queue_url" {
  value = aws_sqs_queue.measurements.url
}

output "dlq_url" {
  value = aws_sqs_queue.measurements_dlq.url
}
