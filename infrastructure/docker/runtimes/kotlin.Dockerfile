# Sandbox runtime image for Kotlin.
#
# There is no maintained official Kotlin image, so this one is built here: the
# official Temurin JDK image plus JetBrains' own compiler release, verified by
# its published SHA-256, and a start-up cache for the compiler (see below). The
# sandbox gateway starts it like every other runtime image (no network,
# read-only, non-root).
#
#   docker build -f infrastructure/docker/runtimes/kotlin.Dockerfile -t nexora/runtime-kotlin:2.5.0 .
#
# For a deployment, push it to the registry the cluster pulls from and keep the
# tag in step with packages/runtime-contracts/src/adapters/kotlin.ts.
# Two stages so the 90 MB download does not stay in the image. Both start from
# the same JDK image: the start-up cache is only valid for the JDK that made it.
FROM eclipse-temurin:25-jdk-alpine AS build

# The compiler release and its published SHA-256. Change both together.
ARG KOTLIN_VERSION=2.5.0
ARG KOTLIN_SHA256=eed3e0c994d7588d27f74e80c5623a97118006d78ed2c5bb756af97903815a27

# Downloaded by the builder itself, which refuses the file if the checksum is
# wrong and, unlike the image's own `wget`, moves on to the host's next address
# when one of them refuses the connection.
ADD --checksum=sha256:${KOTLIN_SHA256} \
    https://github.com/JetBrains/kotlin/releases/download/v${KOTLIN_VERSION}/kotlin-compiler-${KOTLIN_VERSION}.zip \
    /tmp/kotlinc.zip
RUN unzip -q /tmp/kotlinc.zip -d /opt \
 && rm /tmp/kotlinc.zip

# Start-up cache for the compiler.
#
# Most of a small compile is not compiling: it is the JVM loading and linking
# the compiler's own classes (about three seconds of a 3.4 second run). The JDK
# can record that work once and reuse it (the "AOT cache", JDK 25). The compiler
# is run once here on a training file to record it; `nx-kotlinc` then starts
# the compiler with the cache, and a small compile takes under a second.
#
# The cache is only an accelerator. If the JVM cannot use it (different flags,
# a changed jar) it says nothing and starts the slow way.
COPY infrastructure/docker/runtimes/kotlin/nx-kotlinc.args /opt/kotlinc/nx-kotlinc.args
COPY infrastructure/docker/runtimes/kotlin/Training.kt /tmp/train/Training.kt
RUN cd /tmp/train \
 && echo 42 | java -XX:AOTCacheOutput=/opt/kotlinc/kotlinc.aot @/opt/kotlinc/nx-kotlinc.args Training.kt -d out.jar \
 && test -s /opt/kotlinc/kotlinc.aot \
 && chmod a+r /opt/kotlinc/kotlinc.aot /opt/kotlinc/nx-kotlinc.args \
 && rm -rf /tmp/train /tmp/hsperfdata_*

FROM eclipse-temurin:25-jdk-alpine
COPY --from=build /opt/kotlinc /opt/kotlinc
COPY --chmod=755 infrastructure/docker/runtimes/kotlin/nx-kotlinc infrastructure/docker/runtimes/kotlin/nx-kotlin /usr/local/bin/
