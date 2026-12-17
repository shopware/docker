# Shared settings; load with v1/fpm/docker-bake.hcl or v1/frankenphp/docker-bake.hcl.

variable "imageSuffix" {
    default = ""
}

variable "tagPrefix" {
    default = ""
}

# Commit of https://github.com/docker-library/php whose Dockerfiles build PHP
# from source, without waiting for the resulting images on Docker Hub.
variable "phpLibraryRef" {
    default = "6c58a766fb7ecb61a99803a05f2a41998cef2c29"
}

# github-builder supplies the value through its build-secrets input.
# Local builds can provide the same optional secret via COMPOSER_AUTH.
target "_build-secrets" {
    secret = ["id=composer_auth,env=COMPOSER_AUTH"]
}
