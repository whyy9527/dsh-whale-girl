#import <Foundation/Foundation.h>
#include <Python.h>
#include <unistd.h>

int main(void) {
    @autoreleasepool {
        NSBundle *bundle = NSBundle.mainBundle;
        NSString *root = [bundle objectForInfoDictionaryKey:@"WhaleProjectRoot"];
        NSString *python = [root stringByAppendingPathComponent:@".venv/bin/python"];
        NSString *script = [bundle.resourcePath stringByAppendingPathComponent:@"app/desktop.py"];
        NSString *bin = [[bundle objectForInfoDictionaryKey:@"WhaleDSH"] stringByDeletingLastPathComponent];
        NSString *path = [bin stringByAppendingFormat:@":%@", NSProcessInfo.processInfo.environment[@"PATH"] ?: @"/usr/bin:/bin"];
        setenv("PATH", path.UTF8String, 1);
        setenv("WHALE_PROJECT_ROOT", root.fileSystemRepresentation, 1);
        chdir(root.fileSystemRepresentation);
        char *args[] = {(char *)python.fileSystemRepresentation, (char *)script.fileSystemRepresentation, NULL};
        return Py_BytesMain(2, args);
    }
}
