resource "aws_rds_cluster" "main" {
  cluster_identifier          = "${var.project}-db"
  engine                      = "aurora-postgresql"
  engine_mode                 = "provisioned"
  engine_version              = "16.9"
  database_name               = "telemetry"
  master_username             = "postgres"
  manage_master_user_password = true
  enable_http_endpoint        = true
  skip_final_snapshot         = true

  serverlessv2_scaling_configuration {
    min_capacity             = 0
    max_capacity             = 1
    seconds_until_auto_pause = 300
  }
}

resource "aws_rds_cluster_instance" "main" {
  identifier         = "${var.project}-db-1"
  cluster_identifier = aws_rds_cluster.main.id
  instance_class     = "db.serverless"
  engine             = aws_rds_cluster.main.engine
  engine_version     = aws_rds_cluster.main.engine_version
}

resource "terraform_data" "schema" {
  triggers_replace = filesha256("${path.module}/schema.sql")

  provisioner "local-exec" {
    command = "aws rds-data execute-statement --region ${var.region} --resource-arn ${aws_rds_cluster.main.arn} --secret-arn ${aws_rds_cluster.main.master_user_secret[0].secret_arn} --database ${aws_rds_cluster.main.database_name} --sql file://schema.sql"
  }

  depends_on = [aws_rds_cluster_instance.main]
}
