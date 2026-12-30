# Sandbox runtime image for Go.
#
# The official Go image plus one thing: the standard library, already compiled.
# Go ships its standard library as source and compiles the parts a program uses
# into a build cache on first use. A sandbox starts empty every time, so every
# run paid for that again (about nine seconds for "Hello, World!"). Here the
# whole standard library is compiled once, while the image is built, into a
# cache the sandbox reads but cannot write. A run then compiles only the
# learner's own file and links.
#
#   docker build -f infrastructure/docker/runtimes/go.Dockerfile -t nexora/runtime-go:1.24 .
#
# The three settings below are part of the cache key: they must be the same
# here and in packages/runtime-contracts/src/adapters/go.ts, or nothing in the
# cache matches and every run compiles the library again (slow, not wrong).
#
# For a deployment, push it to the registry the cluster pulls from and keep the
# tag in step with the adapter.
FROM golang:1.24-alpine

ENV CGO_ENABLED=0 \
    GOFLAGS=-buildvcs=false \
    GOCACHE=/opt/gocache

# -p 1: one package at a time. Slower, but a parallel build of the library has run a small build machine out of memory.
RUN go build -p 1 std \
 && chmod -R a+rX /opt/gocache
