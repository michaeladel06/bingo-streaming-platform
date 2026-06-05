#!/bin/bash
set -e

echo "Installing OpenJDK 21 locally..."
mkdir -p ~/.jdk
cd ~/.jdk
if [ ! -d "jdk-21.0.2" ]; then
    wget -q https://download.java.net/java/GA/jdk21.0.2/f2283984656d49d69e91c558476027ac/13/GPL/openjdk-21.0.2_linux-x64_bin.tar.gz
    tar -xzf openjdk-21.0.2_linux-x64_bin.tar.gz
    rm openjdk-21.0.2_linux-x64_bin.tar.gz
fi
export JAVA_HOME="$HOME/.jdk/jdk-21.0.2"
export PATH="$JAVA_HOME/bin:$PATH"

echo "Installing Android SDK..."
mkdir -p ~/Android/Sdk/cmdline-tools
cd ~/Android/Sdk/cmdline-tools
if [ ! -d "latest" ]; then
    wget -q https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
    unzip -q commandlinetools-linux-11076708_latest.zip
    mv cmdline-tools latest
fi

export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

echo "Accepting licenses..."
yes | sdkmanager --licenses >/dev/null 2>&1 || true

echo "Installing Android platforms and tools..."
sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0" >/dev/null

echo "Setup complete. Adding environment variables to ~/.bashrc..."
if ! grep -q "ANDROID_HOME" ~/.bashrc; then
    echo '' >> ~/.bashrc
    echo 'export JAVA_HOME="$HOME/.jdk/jdk-21.0.2"' >> ~/.bashrc
    echo 'export ANDROID_HOME="$HOME/Android/Sdk"' >> ~/.bashrc
    echo 'export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"' >> ~/.bashrc
fi

echo "All Done!"
