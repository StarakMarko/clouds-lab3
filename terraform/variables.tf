variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "project" {
  type    = string
  default = "lab3"
}

variable "api_key" {
  type      = string
  sensitive = true
}

variable "alert_email" {
  type = string
}
