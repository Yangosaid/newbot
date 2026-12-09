cmake_minimum_required(VERSION 3.22.1)
project(sandbox C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# llama.cpp and KleidiAI sources are fetched by the :ai:fetchLlama Gradle task (pinned tags, see ai/build.gradle)
set(LLAMA_DIR ${CMAKE_CURRENT_LIST_DIR}/../../../third_party/llama.cpp)
set(KLEIDIAI_DIR ${CMAKE_CURRENT_LIST_DIR}/../../../third_party/kleidiai)
if(NOT EXISTS ${LLAMA_DIR}/CMakeLists.txt)
    message(FATAL_ERROR "llama.cpp missing: run gradle :ai:fetchLlama")
endif()

# Tuned for the Honor 400 (Snapdragon 7 Gen 3: Cortex-A715 + A510, Armv9 with dotprod, i8mm and fp16).
# Same flags suit any phone from 2022 on (Snapdragon 8 Gen 1+, 7 Gen 1+, Dimensity 9000+).
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_CPU_ARM_ARCH "armv8.2-a+dotprod+i8mm+fp16" CACHE STRING "" FORCE)
set(GGML_CPU_KLEIDIAI ON CACHE BOOL "" FORCE)          # Arm's optimized int4/int8 matmul kernels
set(FETCHCONTENT_SOURCE_DIR_KLEIDIAI ${KLEIDIAI_DIR} CACHE PATH "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_COMMON ON CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_APP OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
set(LLAMA_SUBPROCESS OFF CACHE BOOL "" FORCE)

add_subdirectory(${LLAMA_DIR} llama-build)

add_library(sandbox SHARED engine.cpp jni.cpp)
target_include_directories(sandbox PRIVATE ${LLAMA_DIR}/include ${LLAMA_DIR}/common ${LLAMA_DIR}/ggml/include ${LLAMA_DIR}/vendor)
target_link_libraries(sandbox PRIVATE llama-common llama ggml android log)
target_compile_options(sandbox PRIVATE -O3)
# 16 KB page alignment (required on newer Android devices)
target_link_options(sandbox PRIVATE "-Wl,-z,max-page-size=16384")
