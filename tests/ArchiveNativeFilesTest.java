package com.yourpuppy.social;
public class ArchiveNativeFilesTest {
 public static void main(String[] args) {
  if (!MainActivity.archiveMimeAllowed("application/octet-stream") || !MainActivity.archiveMimeAllowed("video/mp4") || !MainActivity.archiveMimeAllowed("image/png")) throw new AssertionError("allow safe downloads");
  if (MainActivity.archiveMimeAllowed("text/html") || MainActivity.archiveMimeAllowed("image/svg+xml") || MainActivity.archiveMimeAllowed("application/javascript")) throw new AssertionError("deny active content");
  String n=MainActivity.archiveName("../a/b\\c\n.txt");
  if(n.indexOf('/')>=0||n.indexOf('\\')>=0||n.indexOf('\n')>=0||n.startsWith("."))throw new AssertionError(n);
  if(!MainActivity.archiveName("相册.png").equals("相册.png")||MainActivity.archiveName("...").isEmpty())throw new AssertionError("filename");
  System.out.println("PASS archive native MIME allowlist and safe local filename");
 }
}
